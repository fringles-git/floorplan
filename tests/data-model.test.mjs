import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lib, makeProject, run, scanAndBuild, readGraph, readJson, cleanup, benignText, controlMs, timedMs, assertWithinBudget } from './helpers.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const { findTables, buildDataModel } = await lib('data-model.mjs');
const LANGS = { sql: 'sql', ts: 'typescript', js: 'javascript', py: 'python' };

/** The model of a few files, as the scan and the build make it. */
function modelOf(files, repoOf = () => '.') {
  return buildDataModel(Object.entries(files).map(([p, src]) => ({ path: p, repo: repoOf(p), tables: findTables(src, { path: p, lang: LANGS[p.split('.').pop()], category: 'code' }) })));
}
const table = (m, id) => m.tables.find((t) => t.id === id);
const cols = (m, id) => table(m, id).cols.map((c) => c.n);
const col = (m, id, n) => table(m, id).cols.find((c) => c.n === n);
const links = (m) => m.relations.map((r) => `${r.from}.${r.cols.join('+')} -> ${r.to}${r.refs.length ? `.${r.refs.join('+')}` : ''}${r.one ? ' one' : ''}${r.optional ? ' optional' : ''}`);

test('SQL: columns, types, keys and lines, with nothing taken from defaults, checks or comments', () => {
  const m = modelOf({ 'db/schema.sql': `-- create table ghost (id int);
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  token text default 'sk_live_not_for_the_map', -- secret, "quoted"
  key text not null,
  balance numeric(10, 2) check (balance is not null and balance > 0),
  created_at timestamp with time zone not null default now(),
  constraint email_ok check (email <> 'a, b')
);
CREATE TABLE "Orders" (
  "id" bigserial,
  "userId" uuid not null references public.users (id) on delete cascade,
  coupon int,
  PRIMARY KEY ("id")
);
` });
  assert.deepEqual(cols(m, 'users'), ['id', 'email', 'token', 'key', 'balance', 'created_at']);
  assert.equal(table(m, 'users').l, 2);
  assert.deepEqual(col(m, 'users', 'email'), { n: 'email', t: 'text', u: 1, nn: 1, l: 4 });
  assert.equal(col(m, 'users', 'balance').t, 'numeric(10,2)');
  assert.equal(col(m, 'users', 'balance').nn, undefined, 'a NOT NULL inside a CHECK says nothing about the column');
  assert.equal(col(m, 'users', 'created_at').t, 'timestamp with time zone');
  assert.equal(table(m, 'orders').name, 'Orders');
  assert.equal(col(m, 'orders', 'id').pk, 1);
  assert.deepEqual(links(m), ['orders.userId -> users.id']);
  assert.doesNotMatch(JSON.stringify(m), /sk_live|ghost|gen_random/);
});

test('SQL: migrations are replayed in file order', () => {
  const m = modelOf({
    'supabase/migrations/001_init.sql': `create table teams (id int primary key, title text);
create table members (id int primary key, team int, nick text, old text);
create table scrap (id int primary key, team_id int references teams(id));
create table profiles (id uuid primary key references auth.users(id), bio text);`,
    'supabase/migrations/002_change.sql': `alter table members add column if not exists owner_id int not null references teams (id), drop column old;
alter table members rename column team to team_id;
alter table only members add constraint members_team_fk foreign key (team_id) references teams(id);
alter table members alter column nick type varchar(80), alter column nick set not null;
alter table teams rename to groups;
drop table if exists scrap cascade;
create unique index on members (nick);
create unique index on members (team_id) where nick is not null;`,
    'supabase/migrations/003_fk.sql': 'alter table members drop constraint members_owner_id_fkey;',
  });
  assert.deepEqual(m.tables.map((t) => t.id), ['auth.users', 'groups', 'members', 'profiles']);
  assert.deepEqual(cols(m, 'members'), ['id', 'team_id', 'nick', 'owner_id']);
  assert.deepEqual({ ...col(m, 'members', 'nick'), l: 0 }, { n: 'nick', t: 'varchar(80)', u: 1, nn: 1, l: 0 });
  assert.deepEqual(links(m), ['members.team_id -> groups.id optional', 'profiles.id -> auth.users.id one']);
  assert.equal(table(m, 'auth.users').external, true, "Supabase's own table is an outside one");
  assert.equal(m.relations[0].f, 'supabase/migrations/002_change.sql', 'a link added later points at the file that adds it');
});

test('SQL: down migrations, function bodies, loaded rows and temporary tables are left out; DO blocks count', () => {
  const m = modelOf({
    'migrations/1.up.sql': 'create table a (id int primary key);',
    'migrations/1.down.sql': 'drop table a;',
    'migrations/2.sql': '-- +goose Up\ncreate table b (id int primary key, a_id int);\n-- +goose Down\ndrop table b;\n',
    'migrations/3.sql': `create function f() returns void as $body$ begin create table hidden (id int); end $body$ language plpgsql;
create temp table t (id int);
create table p1 partition of a for values in (1);
COPY public.a (id) FROM stdin;
don't; create table loaded (id int);
\\.
DO $$ BEGIN
 ALTER TABLE "b" ADD CONSTRAINT "b_a" FOREIGN KEY ("a_id") REFERENCES "public"."a"("id") ON DELETE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
create table c (id int primary key);`,
    'tests/fixtures/x.sql': 'create table fixture (id int);',
  });
  assert.deepEqual(m.tables.map((t) => t.id), ['a', 'b', 'c']);
  assert.deepEqual(links(m), ['b.a_id -> a.id optional']);
});

test('SQL: MySQL and SQL Server spellings', () => {
  const m = modelOf({ 'schema.sql': `CREATE TABLE \`users\` (
  \`id\` int(11) NOT NULL AUTO_INCREMENT,
  \`role\` enum('it\\'s','b,c') NOT NULL COMMENT 'who; what',
  \`boss\` int(11) DEFAULT NULL,
  PRIMARY KEY (\`id\`), KEY \`idx\` (\`boss\`), UNIQUE KEY \`u\` (\`role\`),
  CONSTRAINT \`fk\` FOREIGN KEY (\`boss\`) REFERENCES \`users\` (\`id\`)
) ENGINE=InnoDB;
ALTER TABLE \`users\` CHANGE \`boss\` \`manager\` bigint NOT NULL;
CREATE TABLE [dbo].[Notes] ([Id] int IDENTITY(1,1) PRIMARY KEY, [Body] nvarchar(max) NULL)
GO
CREATE TABLE [dbo].[Tags] ([Id] int PRIMARY KEY)
GO` });
  assert.deepEqual(cols(m, 'users'), ['id', 'role', 'manager']);
  assert.equal(col(m, 'users', 'role').t, 'enum');
  assert.equal(col(m, 'users', 'role').u, 1);
  assert.deepEqual(links(m), ['users.manager -> users.id']);
  assert.deepEqual(cols(m, 'notes'), ['Id', 'Body']);
  assert.ok(table(m, 'tags'));
});

test('cardinality: a link whose columns are unique, or the whole key, is one to one', () => {
  const m = modelOf({ 's.sql': `create table a (x int, y int, primary key (x, y));
create table one (x int not null, y int not null, primary key (x, y), foreign key (x, y) references a (x, y));
create table half (x int not null, y int not null, z int, primary key (x, y, z), foreign key (x, y) references a);
create table u (id int primary key, x int, y int, unique (x, y), foreign key (y, x) references a (y, x));` });
  assert.deepEqual(links(m), ['half.x+y -> a.x+y', 'one.x+y -> a.x+y one', 'u.y+x -> a.y+x one optional']);
});

test('Drizzle: tables, column names, references across files and composite keys; SQL for the same table is one box', () => {
  const m = modelOf({
    'src/db/users.ts': `import { pgTable, serial, text } from 'drizzle-orm/pg-core';
export const users = pgTable('users', { id: serial('id').primaryKey(), fullName: text('full_name').notNull().unique(), nick: text() });`,
    'src/db/posts.ts': `import { pgTable, integer, primaryKey, pgSchema } from 'drizzle-orm/pg-core';
import { users } from './users';
const app = pgSchema('app');
export const posts = app.table('posts', {
  id: integer('id').primaryKey(), // the id
  authorId: integer('author_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  parent: integer('parent_id').references((): AnyPgColumn => posts.id),
});
export const likes = pgTable('likes', { u: integer('user_id').notNull().references(() => users.id), p: integer('post_id').notNull() }, (t) => ({ pk: primaryKey({ columns: [t.u, t.p] }) }));`,
    'drizzle/0000.sql': 'CREATE TABLE "users" ("id" serial PRIMARY KEY NOT NULL, "full_name" text NOT NULL);',
  });
  assert.deepEqual(m.tables.map((t) => `${t.id} ${t.from}`), ['app.posts Drizzle', 'likes Drizzle', 'users SQL']);
  assert.deepEqual(table(m, 'likes').cols.map((c) => [c.n, c.pk]), [['user_id', 1], ['post_id', 1]]);
  assert.deepEqual(links(m), ['app.posts.author_id -> users.id', 'app.posts.parent_id -> app.posts.id optional', 'likes.user_id -> users.id']);
});

test('TypeORM: entities, join columns and one-to-one', () => {
  const m = modelOf({ 'src/entities.ts': `import { Entity, Column } from 'typeorm';
@Entity('people')
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', unique: true }) email: string;
  @Column({ nullable: true }) age?: number;
  @OneToMany(() => Order, (o) => o.user) orders: Order[];
}
@Entity()
export class OrderLine {
  @PrimaryGeneratedColumn()
  id: number;
  @ManyToOne(() => User, (u) => u.orders, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  user: User;
  @OneToOne(() => User) @JoinColumn() gift: User;
}` });
  assert.deepEqual(cols(m, 'people'), ['id', 'email', 'age']);
  assert.equal(col(m, 'people', 'age').nn, undefined);
  assert.deepEqual(links(m), ['order_line.giftId -> people.id one optional', 'order_line.user_id -> people.id']);
});

test('SQLAlchemy: declarative classes, Mapped columns, Flask models and Table()', () => {
  const m = modelOf({ 'app/models.py': `from sqlalchemy import Column, Integer, String, ForeignKey, Table
class Base(DeclarativeBase):
    pass

class User(Base):
    """Someone's account."""
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)  # the key
    email = Column(String(255), unique=True, nullable=False)
    nick: Mapped[Optional[str]] = mapped_column(String(30))
    age: Mapped[int]
    posts: Mapped[list["Post"]] = relationship(back_populates="user")

class BlogPost(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)

tags = Table('tags', Base.metadata, Column('post_id', ForeignKey('blog_post.id'), primary_key=True), Column('name', String))
` });
  assert.deepEqual(cols(m, 'users'), ['id', 'email', 'nick', 'age']);
  assert.deepEqual([col(m, 'users', 'email').t, col(m, 'users', 'nick').nn, col(m, 'users', 'age').nn], ['string', undefined, 1]);
  assert.deepEqual(links(m), ['blog_post.user_id -> users.id', 'tags.post_id -> blog_post.id one']);
});

test('Django: app table names, the implied id, self links and the user model', () => {
  const m = modelOf({
    'shop/models.py': `from django.conf import settings
from django.db import models

class Stamped(models.Model):
    created = models.DateTimeField(auto_now_add=True)
    class Meta:
        abstract = True

class Category(models.Model):
    name = models.CharField(max_length=80, unique=True)
    parent = models.ForeignKey('self', null=True, on_delete=models.CASCADE)

class Order(Stamped):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    category = models.OneToOneField(Category, on_delete=models.CASCADE)
    class Meta:
        db_table = "orders"
`,
    'shop/migrations/0001_initial.py': 'from django.db import models\nclass Migration(models.Model):\n    x = models.IntegerField()\n',
  });
  assert.deepEqual(m.tables.map((t) => t.id), ['auth_user', 'orders', 'shop_category']);
  assert.deepEqual(cols(m, 'orders'), ['id', 'owner_id', 'category_id']);
  assert.deepEqual(links(m), ['orders.category_id -> shop_category.id one', 'orders.owner_id -> auth_user', 'shop_category.parent_id -> shop_category.id optional']);
});

test('two repos with a table of the same name keep one each', () => {
  const m = modelOf({ 'a/s.sql': 'create table users (id int primary key);', 'b/s.sql': 'create table users (id int primary key, a int references users(id));' }, (p) => p[0]);
  assert.deepEqual(m.tables.map((t) => t.id), ['a:users', 'b:users']);
  assert.deepEqual(links(m), ['b:users.a -> b:users.id optional']);
});

test('hostile inputs are read in time', () => {
  const size = 400_000, file = (lang) => ({ path: `x.${lang}`, lang: LANGS[lang], category: 'code' });
  const full = (head, unit) => head + unit.repeat(Math.ceil(size / unit.length));
  const control = controlMs(() => findTables(benignText(size), file('sql')));
  for (const [label, lang, src] of [
    ['unclosed tables', 'sql', full('', 'create table a (b int, ')],
    ['open brackets', 'sql', full('create table a ', '(')],
    ['open quotes', 'sql', full('', `create table "a ('`)],
    ['dollar tags', 'sql', full('', '$a$ $b$ ; ')],
    ['spaces after create', 'sql', full('create', ' ')],
    ['many alters', 'sql', full('create table a (id int);', 'alter table a add b int;')],
    ['unclosed drizzle tables', 'ts', full("import 'drizzle-orm/pg-core';", "const a = pgTable('a', { ")],
    ['unclosed entities', 'ts', full("import 'typeorm';", "@Entity() class A { @Column( ")],
    ['nested classes', 'py', full('import sqlalchemy\n', '  class A(B):\n')],
    ['deep classes', 'py', 'import sqlalchemy\n' + Array.from({ length: 850 }, (_, i) => `${' '.repeat(i)}class A(B):\n`).join('')],
    ['unclosed columns', 'py', full('import sqlalchemy\nclass A(B):\n    __tablename__ = "a"\n', '    a = Column(\n')],
  ]) assertWithinBudget(label, timedMs(() => findTables(src, file(lang))), control, 40, 1500);
});

const NODES = [{ id: 'db', label: 'Database', kind: 'data', paths: ['supabase/**'] }, { id: 'web', label: 'Web', kind: 'ui', paths: ['web/**'] }];
const FILES = { 'web/a.js': 'export const a = 1;\n', 'supabase/migrations/1.sql': 'create table notes (id int primary key, owner uuid references auth.users(id));\n', 'supabase/migrations/2.sql': 'alter table notes add column body text;\n' };

test('scan and build put the model in graph.json and keep it out of the copy to share', () => {
  const root = makeProject(FILES, { arch: { project: { name: 'Notes' }, nodes: NODES } });
  try {
    scanAndBuild(root);
    const { dataModel } = readGraph(root);
    assert.deepEqual(dataModel.tables.map((t) => t.id), ['auth.users', 'notes']);
    assert.deepEqual(cols(dataModel, 'notes'), ['id', 'owner', 'body']);
    run('build.mjs', root, '--no-claude-md', '--artifact');
    assert.doesNotMatch(fs.readFileSync(path.join(root, 'floorplan', 'artifact.html'), 'utf8'), /"dataModel":/);
    execFileSync(process.execPath, [path.join(root, 'floorplan', 'serve.mjs'), '--export', path.join(root, 'copy.html')], { stdio: 'pipe' });
    assert.doesNotMatch(fs.readFileSync(path.join(root, 'copy.html'), 'utf8'), /"dataModel":/);
    run('scan.mjs', root); // re-uses every file's analysis
    assert.ok(readJson(path.join(root, 'floorplan', '.cache', 'scan.json')).reuse.reused >= 3);
    run('build.mjs', root, '--no-claude-md');
    assert.deepEqual(readGraph(root).dataModel, dataModel);
  } finally { cleanup(root); }
});

test('files the map ignores add no tables', () => {
  const root = makeProject(FILES, { arch: { project: { name: 'Notes' }, nodes: NODES, ignore: ['supabase/**'] } });
  try {
    scanAndBuild(root);
    assert.deepEqual(readGraph(root).dataModel, { tables: [], relations: [] });
  } finally { cleanup(root); }
});

test('names the scan cannot read are left out, and never stop the map from building', () => {
  const files = { ...FILES, 'supabase/models.py': `from sqlalchemy import Table, Column, Integer, ForeignKey
odd = Table('odd-items', meta, Column(COL, Integer, ForeignKey('.')), Column(f"{x}_id", Integer), Column(name='real', type_=Integer), Column('other', ForeignKey('user-order-items.id')))
` };
  const root = makeProject(files, { arch: { project: { name: 'Notes' }, nodes: NODES } });
  try {
    scanAndBuild(root);
    const m = readGraph(root).dataModel;
    assert.deepEqual(cols(m, 'odd-items'), ['real', 'other']);
    assert.ok(links(m).includes('odd-items.other -> user-order-items.id optional'), 'a name with dashes is kept whole');
  } finally { cleanup(root); }
});

test('Prisma: columns, mapped names, relations, join tables, and nothing taken from a default', () => {
  const schema = `// model Old { id Int @id }
datasource db { provider = "postgresql" }
enum Role { USER ADMIN }
model User {
  id        Int      @id @default(autoincrement())
  email     String   @unique @db.VarChar(255)
  full      String?  @map("full_name") @default("s3cret // model X {")
  role      Role     @default(USER)
  tags      String[]
  orders    Order[]
  profile   Profile?
  follows   User[]   @relation("Follows")
  followers User[]   @relation("Follows")
  @@map("users")
}
model Profile {
  user   User @relation(fields: [userId], references: [id], onDelete: Cascade)
  userId Int  @id
}
model Order {
  shop  Int
  no    Int
  buyer User @relation(fields: [buyerId], references: [id])
  buyerId Int @map("buyer_id")
  items Item[]
  labels Label[]
  @@id([shop, no])
  @@unique([shop, buyerId])
}
model Item {
  id     Int     @id
  shop   Int
  no     Int
  order  Order   @relation(fields: [shop, no], references: [shop, no])
  labels Label[]
}
model Label { 
  id    BigInt @id
  items Item[]
  orders Order[]
}
`;
  const m = modelOf({ 'prisma/schema.prisma': schema });
  assert.deepEqual(m.tables.map((t) => t.id).sort(), ['_follows', '_itemtolabel', 'item', 'label', 'order', 'profile', 'users']);
  assert.deepEqual(cols(m, 'users'), ['id', 'email', 'full_name', 'role', 'tags']);
  assert.equal(col(m, 'users', 'email').t, 'varchar(255)');
  assert.equal(col(m, 'users', 'tags').t, 'string[]');
  assert.ok(col(m, 'users', 'id').pk && col(m, 'users', 'email').u && !col(m, 'users', 'full_name').nn);
  assert.ok(col(m, 'order', 'shop').pk && col(m, 'order', 'no').pk && col(m, 'order', 'buyer_id').fk);
  assert.equal(table(m, 'users').l, 4);
  assert.equal(col(m, 'users', 'email').l, 6);
  assert.equal(col(m, '_itemtolabel', 'B').t, 'bigint');
  assert.ok(!JSON.stringify(m).includes('s3cret'));
  const got = links(m);
  for (const l of ['order.buyer_id -> users.id', 'item.shop+no -> order.shop+no', '_itemtolabel.A -> item.id', '_itemtolabel.B -> label.id', '_follows.A -> users.id']) assert.ok(got.some((x) => x.startsWith(l)), `${l} in ${got}`);
  assert.ok(got.some((x) => /^profile\.userId -> users\.id one/.test(x)), String(got));
});

test('Prisma: a table its migrations also make is one box, and a scan reads the schema', () => {
  const root = makeProject({
    'prisma/schema.prisma': 'model Tag {\n  id Int @id\n  posts Post[]\n}\nmodel Post {\n  id Int @id\n  tags Tag[]\n}\n',
    'prisma/migrations/1/migration.sql': 'CREATE TABLE "Tag" ("id" INTEGER PRIMARY KEY);\nCREATE TABLE "Post" ("id" INTEGER PRIMARY KEY);\nCREATE TABLE "_PostToTag" ("A" INTEGER NOT NULL REFERENCES "Post"("id"), "B" INTEGER NOT NULL REFERENCES "Tag"("id"));\n',
    'other/schema.prisma': 'model Alone {\n  id Int @id\n}\n',
  }, { arch: { project: { name: 'P', summary: 'x' }, nodes: [{ id: 'a', label: 'A', kind: 'service', summary: 'x', paths: ['**'] }] } });
  try { scanAndBuild(root); assert.deepEqual(readGraph(root).dataModel.tables.map((t) => t.id).sort(), ['_posttotag', 'alone', 'post', 'tag']); } finally { cleanup(root); }
});

test('Prisma: a schema split over several files reads like one file', () => {
  const user = 'model User {\n  id    Int  @id @map("user_id")\n  role  Role @default(USER)\n  email String\n  posts Post[]\n  liked Post[] @relation("Likes")\n  address Missing\n}\n';
  const post = 'model Post {\n  id     Int @id\n  userId Int\n  author User @relation(fields: [userId], references: [id])\n  likers User[] @relation("Likes")\n  tags   Tag[]\n}\n';
  const rest = 'enum Role {\n  USER\n  ADMIN\n}\nmodel Tag {\n  id BigInt @id\n  posts Post[]\n}\n';
  const shape = (m) => ({ tables: m.tables.map((t) => [t.name, t.cols.map((c) => `${c.n} ${c.t}${c.pk ? ' pk' : ''}${c.fk ? ' fk' : ''}`)]), links: links(m) });
  const split = modelOf({ 'prisma/schema/user.prisma': user, 'prisma/schema/post.prisma': post, 'prisma/schema/more/rest.prisma': rest });
  assert.deepEqual(shape(split), shape(modelOf({ 'schema.prisma': user + post + rest })));
  assert.deepEqual(split.tables.map((t) => t.id), ['_likes', '_posttotag', 'post', 'tag', 'user']);
  assert.deepEqual(table(split, 'user').cols.map((c) => c.n), ['user_id', 'role', 'email']);
  // another app's schema next door is not part of this one
  assert.deepEqual(table(modelOf({ 'a/user.prisma': user, 'b/rest.prisma': rest }), 'user').cols.map((c) => c.n), ['user_id', 'email']);
});

test('Prisma schemas built to be slow to read are read quickly', () => {
  for (const u of ['model A {', 'model A {\n a B[]\n}\n', '"', '/*', 'enum A { }', '}', 'a B @relation(fields: [', '@@unique([']) for (const pre of ['', 'model Z {\n']) {
    const src = pre + u.repeat(400000 / u.length), ms = timedMs(() => findTables(src, { path: 'a.prisma' }));
    assert.ok(ms < 1500, `${Math.round(ms)} ms on ${u}`);
  }
});
