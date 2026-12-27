// An endpoint registered in a group answers under the group's address: Go router groups (upstream #134) and Laravel
// route files loaded as a list (#237). Go reuses the same short names in every function, so most of these check
// that a prefix stays with the variable it belongs to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeProject, scanAndBuild, readGraph, cleanup, lib, timedMs } from './helpers.mjs';

const arch = { project: { name: 'P', summary: 'Test fixture.' }, nodes: [{ id: 'a', label: 'A', kind: 'service', summary: 'All.', paths: ['**'] }] };
const routesOf = (files) => {
  const root = makeProject(files, { arch });
  try { scanAndBuild(root); return readGraph(root).routes.map((r) => `${r.m} ${r.p}`).sort(); } finally { cleanup(root); }
};
const { goRoutes } = await lib('go-routes.mjs');
const go = (body) => goRoutes(`package main\n\n${body}\n`, () => 1).map((r) => `${r.method} ${r.path}`);

test('Go groups put their prefix on the routes registered on them', () => {
  assert.deepEqual(go(`func main() {
    r := gin.Default()
    r.GET("/health", health)
    api := r.Group("/api")
    { api.GET("/orders", list); api.POST("", create) }
    v1 := api.Group("/v1", auth(token("x")))
    v1.GET("/users/:id", user).DELETE("/users/:id", remove)
    r.Group("/admin").GET("/stats", stats)
    r.GET("/last", last)
    r.Handle("PUT", "/put", put)
  }`), ['GET /health', 'GET /api/orders', 'POST /api', 'GET /api/v1/users/:id', 'DELETE /api/v1/users/:id', 'GET /admin/stats', 'GET /last', 'PUT /put']);
});

test('a Go prefix stays with its own variable: other functions, shadowing, reassignment, fields', () => {
  assert.deepEqual(go(`func a(r *gin.Engine) { api := r.Group("/a"); api.GET("/x", h) }
func b(r *gin.Engine) { api := r.Group("/b"); api.GET("/x", h) }
func c(api *gin.RouterGroup) { api.GET("/x", h) }
func (s *Server) d(r *gin.Engine) interface{} { r = r.Group("/d"); r.GET("/x", h); return nil }
func e() { r := gin.New(); if on { r := r.Group("/inner"); r.GET("/x", h) }; r.GET("/outer", h) }
func f() { s.api = s.router.Group("/f"); s.api.GET("/x", h); s.router.GET("/plain", h) }`),
  ['GET /a/x', 'GET /b/x', 'GET /x', 'GET /d/x', 'GET /inner/x', 'GET /outer', 'GET /f/x', 'GET /plain']);
});

test('chi closures, gorilla subrouters and prefixes kept in a constant', () => {
  assert.deepEqual(go(`const base = "/api"
func main() {
  r := chi.NewRouter()
  r.Route("/orders", func(r chi.Router) {
    r.Get("/", list)
    r.With(auth).Post("/", create)
    r.Route("/{id}", func(r chi.Router) { r.Get("/", one) })
    r.Group(func(r chi.Router) { r.Use(auth); r.Delete("/all", clear) })
  })
  r.Get("/after", after)
  m := mux.NewRouter()
  sub := m.PathPrefix(base).Subrouter()
  sub.HandleFunc("/items", items)
}`), ['GET /orders', 'POST /orders', 'GET /orders/{id}', 'DELETE /orders/all', 'GET /after', 'ANY /api/items']);
});

test('Go 1.22 patterns carry a method; a request to another server is not an endpoint', () => {
  assert.deepEqual(go(`func main() {
  mux.HandleFunc("GET /orders/{id}", one)
  mux.HandleFunc("POST example.com/orders", create)
  mux.Handle("/files/{path...}", files)
  mux.HandleFunc("GET /{$}", home)
  http.HandleFunc("/plain", plain)
  http.Post("/elsewhere", "application/json", body)
  apiClient.Get("/elsewhere", opts)
  cache.Get("/key")
  s := "r.GET(\\"/string\\", h)"
}`), ['GET /orders/{id}', 'POST /orders', 'ANY /files/*', 'GET /', 'ANY /plain']);
});

test('Go files built to be slow to read are read quickly', () => {
  const n = 40000;
  for (const [name, src] of Object.entries({
    'open groups': 'r.Group("/a", func(r chi.Router) {\n'.repeat(5000) + 'r.GET("/x", h)', 'open braces': '{'.repeat(n * 5) + 'r.GET("/x", h)', 'chains': 'r' + '.Use(a)'.repeat(n) + '.GET("/x", h)',
    'func': 'func ('.repeat(n) + 'r.GET("/x", h)', 'assignments': 'a := '.repeat(n) + 'r.GET("/x", h)', 'dots': 'a.'.repeat(n * 2) + 'r.GET("/x", h)', 'quotes': '"'.repeat(n * 5) + '\nr.GET("/x", h)', 'spaces': 'r.' + ' '.repeat(n * 5) + 'GET("/x", h)',
  })) { const ms = timedMs(() => goRoutes(src, () => 1)); assert.ok(ms < 3000, `${name} took ${Math.round(ms)} ms`); }
});

test('Laravel route files loaded as a list, or by loadRoutesFrom, keep their prefix (#237)', () => {
  const route = (p) => `<?php\nuse Illuminate\\Support\\Facades\\Route;\nRoute::get('${p}', fn () => 1);\n`;
  assert.deepEqual(routesOf({
    'artisan': '', 'composer.json': '{"require":{"laravel/framework":"^11"}}',
    'app/Providers/RouteServiceProvider.php': `<?php
use Illuminate\\Support\\Facades\\Route;
class RouteServiceProvider { public function boot() { $this->routes(function () {
  Route::prefix('api')->middleware('api')->group([ base_path('routes/api.php'), base_path('app/Billing/Routes/api.php'), ]);
  Route::middleware('web')->group(array(base_path('routes/web.php')));
}); } }`,
    'routes/api.php': route('/orders'), 'app/Billing/Routes/api.php': route('/bills'), 'routes/web.php': route('/home'),
    'app/Shop/ShopServiceProvider.php': `<?php
use Illuminate\\Support\\Facades\\Route;
class ShopServiceProvider { public function boot() { Route::prefix('shop')->group(function () { $this->loadRoutesFrom(__DIR__.'/routes.php'); }); } }`,
    'app/Shop/routes.php': route('/cart'),
  }), ['GET /api/bills', 'GET /api/orders', 'GET /home', 'GET /shop/cart']);
});
