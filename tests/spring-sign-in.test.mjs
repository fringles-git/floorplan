// Who may call a Spring endpoint: security filter chains, read in order, and annotations. Each verdict is checked with
// its reason, so an endpoint can't pass as protected because a rule was misread.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeProject, scanAndBuild, readGraph, openEndpoints, cleanup, lib, timedMs } from './helpers.mjs';

const { springFindings, springAccess } = await lib('spring-checks.mjs');
const { extract } = await lib('extract.mjs');
const { lineIndex } = await lib('health.mjs');
const POM = '<artifactId>spring-boot-starter-security</artifactId>';
/** 'METHOD /path' -> 'yes', 'yes @PreAuthorize', 'public', 'maybe …' or 'no' */
const access = (files) => {
  const list = Object.entries(files).filter(([p]) => /\.(java|kt)$/.test(p)).map(([path, src]) => { const x = extract(src, path.endsWith('.kt') ? 'kotlin' : 'java', path); return { path, routes: x.routes, found: springFindings(src, lineIndex(src), x.routes) }; });
  const of = springAccess(list, (p) => list.find((f) => f.path === p).found, (p) => files[p] || '', (n) => /auth|secured|admin/i.test(n));
  return Object.fromEntries(list.flatMap((f) => f.routes.map((r) => { const a = of({ ...r, file: f.path }); return [`${r.method} ${r.path}`, [a.v, a.name].filter(Boolean).join(' ')]; })));
};
const API = `@RestController\n@RequestMapping("/api")\npublic class Api {\n  @GetMapping("/items/{id}")\n  public Item get() { return a; }\n\n  @PostMapping("/items")\n  public Item add() { return a; }\n\n  @PostMapping("/login")\n  public Item login() { return a; }\n}\n`;
const conf = (rules, more = '') => `@Configuration\n@EnableWebSecurity\npublic class Conf {\n  ${more}\n  @Bean\n  public SecurityFilterChain chain(HttpSecurity http) throws Exception {\n    ${rules}\n    return http.build();\n  }\n}\n`;
const withRules = (rules, more) => access({ 'pom.xml': POM, 'Api.java': API, 'Conf.java': conf(rules, more) });
const three = (get, add, login) => ({ 'GET /api/items/{id}': get, 'POST /api/items': add, 'POST /api/login': login });

test('Spring rules are read in order, and the first that matches wins', () => {
  assert.deepEqual(withRules(`http.csrf(c -> c.disable()).authorizeHttpRequests(a -> a.requestMatchers("/api/login").permitAll().requestMatchers(HttpMethod.GET, "/api/items/**").permitAll().anyRequest().authenticated());`), three('public', 'yes', 'public'));
  assert.deepEqual(withRules(`http.authorizeHttpRequests(a -> a.anyRequest().permitAll());`), three('no', 'no', 'no'));
  assert.deepEqual(withRules(`http.authorizeHttpRequests(a -> a.requestMatchers("/**").permitAll());`), three('no', 'no', 'no'));
  assert.deepEqual(withRules(`http.authorizeHttpRequests(a -> a.requestMatchers("/api/**").hasRole("ADMIN").requestMatchers("/api/login").permitAll().anyRequest().permitAll());`), three('yes', 'yes', 'yes'));
  // the older style, methods alone, and several addresses in one rule
  assert.deepEqual(withRules(`http.cors().and().authorizeRequests().antMatchers(HttpMethod.OPTIONS).permitAll().antMatchers(HttpMethod.POST, "/api/login", "/api/items").permitAll().anyRequest().authenticated();`), three('yes', 'public', 'public'));
  // what no rule names: refused by authorizeHttpRequests, let through by authorizeRequests
  assert.deepEqual(withRules(`http.authorizeHttpRequests(a -> a.requestMatchers("/api/login").permitAll());`), three('yes', 'yes', 'public'));
  assert.deepEqual(withRules(`http.authorizeRequests().antMatchers("/admin/**").authenticated();`), three('no', 'no', 'no'));
  // /items/me is one of the many addresses of /items/{id}
  assert.equal(withRules(`http.authorizeHttpRequests(a -> a.requestMatchers("/api/items/me").authenticated().anyRequest().permitAll());`)['GET /api/items/{id}'], 'no');
  assert.deepEqual(withRules(`http.csrf(c -> c.disable());`), three('no', 'no', 'no'), 'a chain with no rules checks no one');
});

test('Spring rules this can’t read are "can’t tell", never protected', () => {
  const doubt = 'maybe the rules in its security configuration';
  assert.deepEqual(withRules(`http.authorizeHttpRequests(a -> a.requestMatchers(props.getOpen()).permitAll().anyRequest().authenticated());`), three(doubt, doubt, doubt));
  assert.deepEqual(withRules(`http.authorizeHttpRequests(a -> a.requestMatchers(OPEN).permitAll().anyRequest().authenticated());`, 'private static final String[] OPEN = { "/api/login", "/docs/**" };'), three('yes', 'yes', 'public'));
  assert.deepEqual(withRules(`http.authorizeHttpRequests(a -> a.anyRequest().access(manager));`), three(doubt, doubt, doubt));
  assert.deepEqual(withRules(`http.authorizeHttpRequests(a -> a.requestMatchers(PathRequest.toStaticResources().atCommonLocations()).permitAll().anyRequest().authenticated());`), three('yes', 'yes', 'yes'));
});

test('several chains: the first whose address matches answers', () => {
  const two = (scope, order) => access({ 'pom.xml': POM, 'Api.java': API, 'Conf.java': `public class Conf {\n  @Bean\n  SecurityFilterChain web(HttpSecurity http) { http.authorizeHttpRequests(a -> a.anyRequest().permitAll()); return http.build(); }\n\n  @Bean\n  @Order(${order})\n  SecurityFilterChain api(HttpSecurity http) { http.securityMatcher("${scope}").authorizeHttpRequests(a -> a.anyRequest().authenticated()); return http.build(); }\n}\n` });
  assert.deepEqual(two('/api/**', 1), three('yes', 'yes', 'yes'));
  assert.deepEqual(two('/other/**', 1), three('no', 'no', 'no'));
  assert.deepEqual(access({ 'pom.xml': POM, 'Api.java': API, 'Conf.java': conf('http.authorizeHttpRequests(a -> a.anyRequest().authenticated());').replace('@Bean', '@Bean\n  @Profile("prod")') })['POST /api/items'], 'maybe the rules in its security configuration');
});

test('the Kotlin DSL', () => {
  const kt = `@Configuration\nclass Conf {\n  @Bean\n  fun chain(http: HttpSecurity): SecurityFilterChain {\n    http {\n      authorizeHttpRequests {\n        authorize("/api/login", permitAll)\n        authorize(HttpMethod.GET, "/api/items/**", permitAll)\n        authorize(anyRequest, authenticated)\n      }\n    }\n    return http.build()\n  }\n}\n`;
  assert.deepEqual(access({ 'build.gradle.kts': 'implementation("org.springframework.boot:spring-boot-starter-security")', 'Api.java': API, 'Conf.kt': kt }), three('public', 'yes', 'public'));
});

test('annotations count when they are switched on, and win over an address left open', () => {
  const api = (on, cls = '') => access({ 'pom.xml': POM, 'Conf.java': conf('http.authorizeHttpRequests(a -> a.anyRequest().permitAll());').replace('@EnableWebSecurity', on), 'Only.java': `@Target(METHOD)\n@PreAuthorize("hasRole('ADMIN')")\npublic @interface AdminOnly {}\n`, 'A.java': `@RestController\n${cls}\npublic class A {\n  @GetMapping("/a")\n  @PreAuthorize("hasRole('USER')")\n  public A a() { return a; }\n\n  @Secured({"ROLE_A"})\n  @GetMapping("/b")\n  public A b() { return a; }\n\n  @AdminOnly\n  @PostMapping("/c")\n  public A c(@AuthenticationPrincipal User u) { return a; }\n\n  @PreAuthorize("permitAll()")\n  @PostMapping("/d")\n  public A d() { return a; }\n\n  @PostMapping("/e")\n  public A e(@AuthenticationPrincipal User u) { return a; }\n}\n` });
  assert.deepEqual(api('@EnableMethodSecurity'), { 'GET /a': 'yes @PreAuthorize', 'GET /b': 'maybe @Secured', 'POST /c': 'yes @PreAuthorize', 'POST /d': 'public', 'POST /e': 'no' });
  assert.equal(api('@EnableMethodSecurity(securedEnabled = true)')['GET /b'], 'yes @Secured');
  assert.equal(api('')['GET /a'], 'maybe @PreAuthorize', 'nothing switches it on');
  assert.equal(api('@EnableMethodSecurity', `@PreAuthorize("isAuthenticated()")`)['POST /e'], 'yes @PreAuthorize');
  assert.equal(api('@EnableMethodSecurity', `@PreAuthorize("isAuthenticated()")`)['POST /d'], 'public');
});

test('no rules: Spring Boot’s security starter locks everything, a filter may, and otherwise it’s open', () => {
  assert.deepEqual(access({ 'pom.xml': POM, 'Api.java': API }), three('yes', 'yes', 'yes'));
  assert.deepEqual(access({ 'pom.xml': '<project/>', 'Api.java': API }), three('no', 'no', 'no'));
  assert.deepEqual(access({ 'a/pom.xml': POM, 'a/X.java': API.replaceAll('/api', '/a'), 'b/pom.xml': '<project/>', 'b/Api.java': API })['POST /api/items'], 'no', 'another module’s security isn’t this one’s');
  const filter = `public class KeyFilter extends OncePerRequestFilter {\n  void doFilterInternal() { if (key == null) { response.sendError(401); return; } }\n}\n`;
  assert.equal(access({ 'pom.xml': '<project/>', 'Api.java': API, 'KeyFilter.java': filter })['POST /api/items'], 'maybe KeyFilter');
  assert.equal(access({ 'pom.xml': '<project/>', 'Api.java': API.replace('public Item add() { return a; }', 'public Item add() { if (u == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED); return a; }') })['POST /api/items'], 'yes');
});

test('Health shows it, and says so in plain words', () => {
  const root = makeProject({ 'pom.xml': POM, 'src/Api.java': API, 'src/Conf.java': conf(`http.authorizeHttpRequests(a -> a.requestMatchers(HttpMethod.GET, "/**").authenticated().anyRequest().permitAll());`) }, { arch: { project: { name: 'P', summary: 'x' }, nodes: [{ id: 'a', label: 'A', kind: 'service', summary: 'x', paths: ['**'] }] } });
  try { scanAndBuild(root); assert.deepEqual(openEndpoints(readGraph(root)), ['POST /api/items']); } finally { cleanup(root); }
});

test('Spring files built to be slow to read are read quickly', () => {
  const n = 30000;
  for (const src of ['@PreAuthorize(', '@GetMapping("/a") ', 'HttpSecurity http) { ', '.requestMatchers("/a")', 'class A { ', '@A(@GetMapping ', '@interface A ', 'HttpSecurity h){x.authorizeRequests().antMatchers(A', 'class AFilter extends Filter { UNAUTHORIZED ', ' '.repeat(50)].map((u) => `HttpSecurity Mapping\n${u.repeat(n)}`)) {
    const ms = timedMs(() => springFindings(src, () => 1, [{}]));
    assert.ok(ms < 2500, `${Math.round(ms)} ms on ${src.slice(20, 60)}`);
  }
});

test('Spring rules kept somewhere this can’t see are "can’t tell"', () => {
  const doubt = 'maybe the rules in its security configuration', all = three(doubt, doubt, doubt);
  assert.deepEqual(withRules('http.authorizeHttpRequests(this::rules);'), all);
  assert.deepEqual(withRules('http.authorizeHttpRequests(customizer).formLogin(withDefaults());'), all);
  assert.deepEqual(withRules('rules.apply(http);'), all, 'another class sets it up');
});

test('Spring Boot’s default lock counts only when nothing switches it off', () => {
  const doubt = 'maybe the rules in its security configuration';
  const on = (more) => access({ 'pom.xml': POM, 'Api.java': API, ...more })['POST /api/items'];
  assert.equal(on({}), 'yes');
  assert.equal(on({ 'App.java': '@SpringBootApplication(exclude = { SecurityAutoConfiguration.class })\npublic class App {}\n' }), 'no');
  assert.equal(on({ 'src/main/resources/application.properties': 'spring.autoconfigure.exclude=org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration\n' }), 'no');
  assert.equal(on({ 'src/main/resources/application.yml': 'spring:\n  autoconfigure:\n    exclude:\n      - org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration\n' }), 'no');
  // rules in another module of the project, under a name this one's build file doesn't show
  assert.equal(on({ 'common-sec/pom.xml': '<project/>', 'common-sec/Conf.java': conf('http.authorizeHttpRequests(a -> a.anyRequest().permitAll());') }), doubt);
});
