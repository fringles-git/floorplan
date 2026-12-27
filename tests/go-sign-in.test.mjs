// Who may call a Go endpoint, and where it answers when its router is handed to another file. A check counts for what
// its code does: a middleware that lets strangers through must never make an endpoint look protected.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeProject, scanAndBuild, readGraph, openEndpoints, cleanup, lib, timedMs } from './helpers.mjs';

const arch = { project: { name: 'P', summary: 'Test fixture.' }, nodes: [{ id: 'a', label: 'A', kind: 'service', summary: 'All.', paths: ['**'] }] };
const graphOf = (files) => {
  const root = makeProject({ 'go.mod': 'module example.com/shop\n\ngo 1.22\n', ...files }, { arch });
  try { scanAndBuild(root); return readGraph(root); } finally { cleanup(root); }
};
const routes = (g) => g.routes.map((r) => `${r.m} ${r.p}`).sort();
// { sure: open for certain, unsure: names Health couldn't confirm }
const verdict = (g) => {
  const low = g.health.issues.filter((i) => i.id.startsWith('custom-guard:'));
  const unsure = low.flatMap((i) => i.items.map((id) => { const r = g.routes[+id.slice(2)]; return `${r.m} ${r.p}`; }));
  return { sure: openEndpoints(g).filter((r) => !unsure.includes(r)), unsure: unsure.sort() };
};
const AUTH = `package auth
import ("net/http"; "github.com/gin-gonic/gin")
func Required(must bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.GetHeader("Authorization") == "" {
			if must { c.AbortWithStatus(http.StatusUnauthorized) }
			return
		}
		c.Next()
	}
}
func Optional(c *gin.Context) {
	if c.GetHeader("Authorization") == "" { c.Next(); return }
	if !valid(c) { c.AbortWithStatus(401); return }
	c.Next()
}
func deny(c *gin.Context) { c.AbortWithStatus(401) }
func Admin(c *gin.Context) { if !valid(c) { deny(c); return }; c.Next() }
func Auth() gin.HandlerFunc { return func(c *gin.Context) { c.Set("a", 1); c.Next() } }
`;
const main = (body) => ({ 'auth/auth.go': AUTH, 'main.go': `package main\nimport ("github.com/gin-gonic/gin"; "example.com/shop/auth"; "example.com/shop/orders")\nfunc main() {\n\tr := gin.Default()\n${body}\n}\n` });

test('a Go check counts for what its code does, not for its name', () => {
  const of = (mw) => verdict(graphOf(main(`\tapi := r.Group("/api", ${mw})\n\tapi.POST("/x", add)`)));
  assert.deepEqual(of('auth.Required(true)'), { sure: [], unsure: [] });
  assert.deepEqual(of('auth.Admin'), { sure: [], unsure: [] });
  assert.deepEqual(of('auth.Required(false)').sure, ['POST /api/x']);
  assert.deepEqual(of('auth.Required(cfg.Strict)').unsure, ['POST /api/x'], 'depends on a setting');
  assert.deepEqual(of('auth.Optional').unsure, ['POST /api/x'], 'lets a caller through who sent nothing');
  assert.deepEqual(of('auth.Auth()').sure, ['POST /api/x'], 'only named like a check');
  assert.deepEqual(of('gin.BasicAuth(gin.Accounts{"a": pw})'), { sure: [], unsure: [] });
  assert.deepEqual(of('gin.Logger()').sure, ['POST /api/x']);
});

test('a Go check covers what comes after it on the same router, and nothing else', () => {
  const g = graphOf(main(`	r.POST("/before", add)
	open := r.Group("/open")
	mw := auth.Required(true)
	r.POST("/one", mw, add)
	r.Group("/side").Use(mw).POST("/a", add)
	r.POST("/still-open", add)
	r.Use(mw)
	r.POST("/after", add)
	open.POST("/made-before", add)
	if cfg.Auth { late := r.Group("/late"); late.POST("/y", add) }
	in := r.Group("/in")
	in.POST("/z", func(c *gin.Context) { add(c) })`));
  assert.deepEqual(verdict(g), { sure: ['POST /before', 'POST /open/made-before', 'POST /still-open'], unsure: [] });
  const sometimes = verdict(graphOf(main(`	if cfg.Auth { r.Use(auth.Required(true)) }\n	r.POST("/x", add)`)));
  assert.deepEqual(sometimes, { sure: [], unsure: ['POST /x'] });
});

test('a router handed to another file keeps its address and its checks, per function', () => {
  const orders = `package orders
import "github.com/gin-gonic/gin"
func Register(router *gin.RouterGroup) {
	router.POST("", create)
	router.DELETE("/:id", remove)
}
func Public(router *gin.RouterGroup) { router.GET("/:id", get); router.POST("/quote", quote) }
func Forgotten(router *gin.RouterGroup) { router.POST("/lost", lost) }
`;
  const g = graphOf({ ...main(`	v1 := r.Group("/api")
	orders.Public(v1.Group("/orders"))
	v1.Use(auth.Required(true))
	orders.Register(v1.Group("/orders"))`), 'orders/routes.go': orders });
  assert.deepEqual(routes(g), ['DELETE /api/orders/:id', 'GET /api/orders/:id', 'POST /api/orders', 'POST /api/orders/quote', 'POST /lost']);
  assert.deepEqual(verdict(g), { sure: ['GET /api/orders/:id', 'POST /api/orders/quote'], unsure: ['POST /lost'] });
});

test('chi: routers made by a function are mounted where they are used, each type its own', () => {
  const g = graphOf({
    'main.go': `package main
import ("net/http"; "github.com/go-chi/chi/v5")
func main() {
	r := chi.NewRouter()
	r.Mount("/users", usersResource{}.Routes())
	r.Route("/v2", func(r chi.Router) {
		r.Use(requireUser)
		r.Mount("/todos", todosResource{}.Routes())
	})
	r.With(requireUser).Post("/one", add)
	r.Post("/two", add)
	http.ListenAndServe(":80", r)
}
func requireUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if user(r) == nil { http.Error(w, "no", http.StatusUnauthorized); return }
		next.ServeHTTP(w, r)
	})
}
`,
    'users.go': `package main\nimport "github.com/go-chi/chi/v5"\ntype usersResource struct{}\nfunc (rs usersResource) Routes() chi.Router {\n\tr := chi.NewRouter()\n\tr.Post("/", rs.Create)\n\treturn r\n}\n`,
    'todos.go': `package main\nimport "github.com/go-chi/chi/v5"\ntype todosResource struct{}\nfunc (rs todosResource) Routes() chi.Router {\n\tr := chi.NewRouter()\n\tr.Put("/{id}", rs.Update)\n\treturn r\n}\n`,
  });
  assert.deepEqual(routes(g), ['POST /one', 'POST /two', 'POST /users', 'PUT /v2/todos/{id}']);
  assert.deepEqual(verdict(g), { sure: ['POST /two', 'POST /users'], unsure: [] });
});

test('net/http: a check around one handler, around the whole server, or inside the handler', () => {
  const web = (body, rest = '') => verdict(graphOf({ 'main.go': `package main
import "net/http"
func main() {
	mux := http.NewServeMux()
${body}
}
func auth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !ok(r) { w.WriteHeader(http.StatusUnauthorized); return }
		next.ServeHTTP(w, r)
	})
}
func logging(next http.Handler) http.Handler { return next }
${rest}` }));
  const two = `	mux.Handle("POST /a", auth(http.HandlerFunc(a)))\n	mux.HandleFunc("POST /b", b)\n`;
  assert.deepEqual(web(two + '	http.ListenAndServe(":80", mux)').sure, ['POST /b']);
  assert.deepEqual(web(two + '	http.ListenAndServe(":80", logging(auth(mux)))').sure, []);
  assert.deepEqual(web(two + '	http.ListenAndServe(":80", logging(mux))').sure, ['POST /b']);
  assert.deepEqual(web(two, `func b(w http.ResponseWriter, r *http.Request) { if who(r) == "" { http.Error(w, "", 401); return }; save() }`).sure, []);
  assert.deepEqual(web(two, `func b(w http.ResponseWriter, r *http.Request) { if status == http.StatusUnauthorized { retry() }; save() }`).sure, ['POST /b']);
  // a sign-in endpoint refusing a wrong password doesn't make the project one that checks its callers
  const g = graphOf({ 'main.go': `package main\nimport "net/http"\nfunc main() {\n\thttp.HandleFunc("POST /login", login)\n\thttp.HandleFunc("POST /x", x)\n}\nfunc login(w http.ResponseWriter, r *http.Request) { http.Error(w, "", 401) }\n` });
  assert.ok(g.health.issues.some((i) => i.id.startsWith('no-auth:')));
});

test('Echo and gorilla: Use on the server covers routes registered above it', () => {
  const check = `func auth(next echo.HandlerFunc) echo.HandlerFunc { return func(c echo.Context) error { if c.Get("u") == nil { return echo.ErrUnauthorized }; return next(c) } }`;
  const e = (body) => verdict(graphOf({ 'main.go': `package main\nimport "github.com/labstack/echo/v4"\nfunc main() {\n\te := echo.New()\n${body}\n}\n${check}\n` })).sure;
  assert.deepEqual(e(`	e.POST("/x", add)\n	e.Use(auth)`), []);
  assert.deepEqual(e(`	e.POST("/x", add, auth)\n	e.POST("/y", add)`), ['POST /y']);
  assert.deepEqual(e(`	g := e.Group("/g")\n	g.POST("/x", add)\n	g.Use(auth)`), ['POST /g/x']);
});

test('reading Go checks stays quick on code built to be slow', async () => {
  const { goFile } = await lib('go-routes.mjs');
  const n = 20000;
  for (const src of [`func a() {\n${'r.Use(x)\nr.GET("/a", b)\n'.repeat(n / 2)}}`, 'func a(' + 'f('.repeat(n * 3), 'func a() {' + 'if x {'.repeat(n * 2), `func a() {${'if !ok { return 401 }\n'.repeat(n)}}`, 'x := y\n'.repeat(n * 2), 'r.Mount("/a", f(g(h('.repeat(n), 'r.Use(func(){'.repeat(n / 4), 'import (\n'.repeat(n * 3)]) {
    const ms = timedMs(() => goFile(src, () => 1));
    assert.ok(ms < 1500, `${Math.round(ms)} ms on ${src.slice(0, 30)}`);
  }
});
