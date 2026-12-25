/**
 * Small realistic samples run through all four analysers together.
 *
 * Each sample lists exactly the rules that should fire, so it fails on a false
 * positive as well as on a miss.
 */

import { describe, it, expect } from 'vitest';
import { SecurityAnalyzer } from './SecurityAnalyzer';
import { SecretScanner } from './SecretScanner';
import { PerformanceAnalyzer } from './PerformanceAnalyzer';
import { CodeSmellDetector } from './CodeSmellDetector';

const analyzers = [new SecurityAnalyzer(), new SecretScanner(), new PerformanceAnalyzer(), new CodeSmellDetector()];

async function rules(languageId: string, content: string): Promise<string[]> {
  const context = { fileUri: 'sample', content, languageId, config: { enabled: true, severity: {} } };
  const results = await Promise.all(analyzers.map(analyzer => analyzer.analyze(context)));
  return results.flat().map(d => `${d.range.start.line + 1}:${d.code}`).sort();
}

type Sample = [name: string, language: string, code: string, expected: string[]];

const KEY = 'k3Jx9QpL2vRt7WmZ4nBc8YhD';
const HEX = '9f86d081884c7d659a2feaa0c55ad015';

const samples: Sample[] = [
  // SQL injection
  ['js concat', 'javascript', 'db.query("SELECT * FROM users WHERE id = " + userId);', ['1:sql-injection']],
  ['js several parts', 'javascript', 'const q = "SELECT * " +\n  "FROM users " +\n  "WHERE name = \'" + name + "\'";', ['1:sql-injection']],
  ['js multi-line template', 'javascript', 'const q = `\n  SELECT *\n  FROM users\n  WHERE id = ${id}\n`;', ['1:sql-injection']],
  ['js lower case', 'javascript', 'db.run(`delete from users where id = ${id}`);', ['1:sql-injection']],
  ['js expression operand', 'javascript', 'db.query("SELECT * FROM t WHERE a = " + getId(req, 1));', ['1:sql-injection']],
  ['js placeholders', 'javascript', 'db.query("SELECT * FROM users WHERE id = ?", [userId]);', []],
  ['js tagged template', 'typescript', 'const rows = await sql`SELECT * FROM users WHERE id = ${id}`;', []],
  ['js IN list of markers', 'javascript', "db.query(`SELECT * FROM t WHERE id IN (${ids.map(() => '?').join(',')})`, ids);", []],
  ['js constant table name', 'javascript', 'db.query("SELECT * FROM " + USERS_TABLE);', []],
  ['js numeric cast', 'javascript', 'db.query(`SELECT * FROM t LIMIT ${Number(limit)}`);', []],
  ['js identifiers and prose', 'javascript', 'const selected = selectedItems + 1;\nconst message = "Please select a file from " + folder;\nlabel = "Update " + name;\ncreateUser(count + offset);', []],
  ['py f-string', 'python', 'cur.execute(f"SELECT * FROM users WHERE id = {user_id}")', ['1:sql-injection']],
  ['py percent', 'python', 'cur.execute("SELECT * FROM users WHERE id = %s" % user_id)', ['1:sql-injection']],
  ['py format', 'python', 'cur.execute("SELECT * FROM users WHERE id = {}".format(user_id))', ['1:sql-injection']],
  ['py parameters', 'python', 'cur.execute("SELECT * FROM users WHERE id = %s", (user_id,))', []],
  ['py docstring', 'python', 'def f():\n    """SELECT things FROM the list + more"""\n    return 1', []],
  ['java concat', 'java', 'String q = "SELECT * FROM users WHERE name = \'" + name + "\'";', ['1:sql-injection']],
  ['java String.format', 'java', 'String q = String.format("SELECT * FROM users WHERE id = %s", id);', ['1:sql-injection']],
  ['java prepared', 'java', 'PreparedStatement ps = c.prepareStatement("SELECT * FROM users WHERE id = ?");', []],

  // XSS
  ['innerHTML variable', 'javascript', 'el.innerHTML = value;', ['1:xss-vulnerability']],
  ['innerHTML literal then variable', 'javascript', 'el.innerHTML = "<b>" + name + "</b>";', ['1:xss-vulnerability']],
  ['innerHTML template', 'javascript', 'el.innerHTML = `<b>${name}</b>`;', ['1:xss-vulnerability']],
  ['innerHTML append', 'javascript', 'el.innerHTML += row;', ['1:xss-vulnerability']],
  ['innerHTML safe', 'javascript', "el.innerHTML = '';\nel.innerHTML = \"<b>hi</b>\";\nif (el.innerHTML === old) { go(); }\nel.innerHTML = DOMPurify.sanitize(value);\nel.innerHTML = `<b>${escapeHtml(name)}</b>`;", []],
  ['document.write', 'javascript', 'document.write("<p>" + name);\ndocument.write("<p>static</p>");', ['1:xss-vulnerability']],
  ['insertAdjacentHTML', 'javascript', "el.insertAdjacentHTML('beforeend', html);\nel.insertAdjacentHTML('beforeend', '<br>');", ['1:xss-vulnerability']],
  ['jsx raw html', 'javascript', 'const a = <div dangerouslySetInnerHTML={{ __html: post.body }} />;', ['1:xss-vulnerability']],

  // Command injection
  ['js exec', 'javascript', "exec('ls ' + dir);\nexec(`ls ${dir}`);\nexec('ls -la');\npattern.exec('a' + b);", ['1:command-injection', '2:command-injection']],
  ['js spawn', 'javascript', "spawn('npm', ['install'], { shell: true });\nspawn(command, { shell: true });\nspawn('ls', [dir]);", ['2:command-injection']],
  ['py commands', 'python', 'os.system("ls " + path)\nos.system("ls")\nsubprocess.run(["ls", path])\nsubprocess.run(f"ls {path}", shell=True)\nos.system("ls " + shlex.quote(path))', ['1:command-injection', '4:command-injection']],
  ['java commands', 'java', 'Runtime.getRuntime().exec("ls " + dir);\nRuntime.getRuntime().exec("ls");', ['1:command-injection']],

  // Path traversal
  ['js files', 'javascript', "fs.readFile('/uploads/' + name, cb);\nfs.readFile('/uploads/a.txt', cb);\nfs.readFile(`${__dirname}/a.txt`, cb);\nfs.readFile(path.join(root, `${lang}.json`), cb);\nfs.readFile('/uploads/' + path.basename(name), cb);", ['1:path-traversal']],
  ['py files', 'python', 'with open("report.pdf") as f:\n    pass\nwith open("data/" + name) as f:\n    pass\nimage = Image.open("a" + b)\np = os.path.join(root, "leaf")', ['3:path-traversal']],
  ['java files', 'java', 'File f = new File("/uploads/" + name);\nFile g = new File("/uploads/a.txt");', ['1:path-traversal']],

  // Deserialization and evaluation
  ['js eval', 'javascript', 'eval(code);\nconst data = JSON.parse(req.body);\nmodel.eval();\nretrieval(x);', ['1:unsafe-deserialization']],
  ['py pickle and yaml', 'python', 'a = pickle.loads(data)\nb = yaml.load(text)\nc = yaml.load(text, Loader=yaml.SafeLoader)\nd = yaml.safe_load(text)\nmodel.eval()\ne = ast.literal_eval(text)', ['1:unsafe-deserialization', '2:unsafe-deserialization']],
  ['java readObject', 'java', 'ObjectInputStream input = new ObjectInputStream(stream);\nObject o = input.readObject();\nObject p = json.readObject();', ['2:unsafe-deserialization']],

  // Data flow
  ['js tainted command', 'javascript', 'const cmd = req.query.cmd;\nconst full = cmd.trim();\nexec(full);', ['3:dataflow-command-injection']],
  ['js destructured path', 'javascript', 'const { file } = req.params;\nfs.readFile(file, cb);\nres.sendFile(path.join(root, file));', ['2:dataflow-path-traversal', '3:dataflow-path-traversal', '3:dataflow-path-traversal']],
  ['js sanitised', 'javascript', 'const file = path.basename(req.params.file);\nfs.readFile(file, cb);\nlet id = req.query.id;\nid = parseInt(id, 10);\nexec(id);', []],
  ['js unrelated input', 'javascript', 'const inputStyle = getInput();\nupdateState(inputStyle);\nselectItem(inputStyle);\nopenPanel(inputStyle);', []],
  ['js same name elsewhere', 'javascript', 'function a(req) {\n  const file = req.query.file;\n  return file.length;\n}\nfunction b(file) {\n  return fs.readFileSync(file);\n}', []],
  ['py tainted', 'python', 'name = request.args.get("name")\nos.system(name)\nopen(name)', ['2:dataflow-command-injection', '3:dataflow-path-traversal', '3:memory-leak']],
  ['py argv file', 'python', 'path = sys.argv[1]\nwith open(path) as f:\n    print(f.read())', []],
  ['java tainted', 'java', 'String name = request.getParameter("name");\nFile f = new File(name);', ['2:dataflow-path-traversal']],

  // Secrets
  ['secrets', 'javascript', `const apiKey = "${KEY}";\nconst c = { "api_key": "${HEX}", password: 'Tr0ub4dor&3' };\nconst db = "postgres://app:hunter2hunter2@db/app";\n// const token = "${KEY}"`, ['1:generic-api-key', '2:generic-api-key', '2:password-assignment', '3:connection-string', '4:generic-secret']],
  ['typed secret', 'typescript', `const apiKey: string = "${KEY}";`, ['1:generic-api-key']],
  ['specific rule wins', 'javascript', `const githubToken = "${'ghp_' + 'k3Jx9QpL2vRt7WmZ4nBc8YhDa5Fe6Gu1Hi0K'}";`, ['1:github-token']],
  ['not secrets', 'javascript', 'const passwordLabel = "Enter your password";\nconst a = { password: "Enter your password", token: "refresh-token-has-expired" };\nconst url = `postgres://${user}:${password}@${host}/db`;\nconst apiKey = process.env.API_KEY;\nconst authToken = `${prefix}-abcdefgh12345678`;\nconst passwordPath = { password: "/run/secrets/db" };', []],

  // Performance
  ['nested loops once', 'javascript', 'for (const a of x) {\n  for (const b of y) {\n    for (const c of z) {\n      for (const d of w) { use(a, b, c, d); }\n    }\n  }\n}', ['4:nested-loops']],
  ['two loops', 'python', 'for i, a in enumerate(x):\n    for b in y:\n        print(a, b)', []],
  ['py three loops', 'python', 'for i, a in enumerate(x):\n    for b, c in y:\n        while c:\n            c -= 1', ['3:nested-loops']],
  ['sequential loops', 'javascript', 'for (const a of x) { f(a); }\nfor (const a of x) { f(a); }\nfor (const a of x) { f(a); }', []],
  ['do while', 'javascript', 'do {\n  for (const a of x) { f(a); }\n} while (more());', []],
  ['js blocking', 'javascript', "async function load() {\n  return readFileSync('a');\n}\nfunction sync() {\n  return fs.readFileSync('a');\n}\nconst go = async () => {\n  fs.existsSync('a');\n};", ['2:blocking-operation', '8:blocking-operation']],
  ['py blocking ends with function', 'python', 'async def a():\n    time.sleep(1)\n\ndef b():\n    time.sleep(1)', ['2:blocking-operation']],
  ['leaks', 'javascript', "setInterval(tick, 1000);\nsetTimeout(tick, 1000);\nwindow.addEventListener('load', go, { once: true });\nfs.createReadStream('a').pipe(out);", ['1:memory-leak']],
  ['java resources', 'java', 'try (FileReader r = new FileReader("a")) { use(r); }\nFileReader s = new FileReader("b");', ['2:memory-leak']],
  ['string building', 'javascript', "let out = '';\nlet total = 0;\nfor (const a of x) {\n  out += a;\n  total += a;\n}\nout += 'end';", ['4:inefficient-string']],
  ['py string building ends with loop', 'python', "out = ''\nfor a in x:\n    out += a\nout += 'end'", ['3:inefficient-string']],
  ['react', 'javascript', 'const App = (props) => {\n  const style = { color: "red" };\n  const [open, setOpen] = useState(false);\n  return <div style={style} />;\n};\nconst helper = () => {\n  const style = { color: "red" };\n  return style;\n};', ['2:unnecessary-recomputation']],

  // Code smells
  ['control words are not functions', 'javascript', 'if (a) {\n  b();\n}\nfor (const x of y) {\n  c(x);\n}', []],
  ['params', 'typescript', 'function f(a: Map<string, number>, b: number, c: number, d: number, e: number): void {}\nfunction g(\n  a: number,\n  b: number,\n  c: number,\n  d: number,\n  e: number,\n  f: number\n): void {}', ['2:too-many-params']],
  ['py self not counted', 'python', 'class A:\n    def f(self, a, b, c, d, e):\n        pass\n    def g(self, a, b, c, d, e, h):\n        pass', ['4:too-many-params']],
  ['java generics', 'java', 'class A {\n  public Map<String, Integer> f(int a, int b, int c, int d, int e, int g) { return null; }\n  public A(int a, int b, int c, int d, int e, int g) { }\n}', ['2:too-many-params', '3:too-many-params']],
  ['nesting of four', 'javascript', 'function f() {\n  if (a) {\n    if (b) {\n      if (c) {\n        if (d) {\n          g({ a: { b: { c: 1 } } });\n        }\n      }\n    }\n  }\n}', []],
  ['nesting of five', 'python', 'def f():\n    if a:\n        for b in c:\n            while d:\n                if e:\n                    if g:\n                        h()', ['6:deep-nesting']],
  ['else if counted once', 'javascript', `function f(x) {\n  if (x === 0) { return 0; }\n${Array.from({ length: 8 }, (_, i) => `  else if (x === ${i + 1}) { return ${i + 1}; }`).join('\n')}\n  return a?.b ?? c;\n}`, []],
  ['complexity over ten', 'javascript', `function f(x) {\n  return ${Array.from({ length: 11 }, (_, i) => `x === ${i}`).join(' || ')};\n}`, ['1:high-complexity']],
  ['braces and loops in strings', 'javascript', 'function f() {\n  log("for (;;) { for (;;) { for (;;) {");\n}\n// eval(x); el.innerHTML = y;\n/* exec("a" + b) */\nconst re = /["\'`{]/;\nconst ok = "eval(x)";', []],
  ['unterminated input', 'javascript', 'const a = `open ${ { ;\nconst b = "x', []]
];

describe('analyser samples', () => {
  it.each(samples)('%s', async (_name, language, code, expected) => {
    expect(await rules(language, code)).toEqual(expected);
  });

  it('reports the exact range of a finding', async () => {
    const [finding] = await analyzers[0].analyze({
      fileUri: 'a', languageId: 'javascript', config: { enabled: true, severity: {} },
      content: 'const a = 1;\n  el.innerHTML = name;'
    });
    expect(finding.range).toEqual({ start: { line: 1, character: 4 }, end: { line: 1, character: 21 } });
  });

  it('copes with Windows line endings', async () => {
    expect(await rules('python', 'async def a():\r\n    time.sleep(1)\r\n\r\ndef b():\r\n    time.sleep(1)\r\n'))
      .toEqual(['2:blocking-operation']);
  });

  it.each(['javascript', 'typescript', 'python', 'java'])('analyses large %s input quickly', async language => {
    const awkward = ['(', '"SELECT ', 'a '.repeat(5000), 'x = "a" + '.repeat(2000), '{'.repeat(5000), 'const a: b<c'.repeat(2000), 'public '.repeat(3000), 'f('.repeat(3000)];
    for (const content of awkward.concat('const a = b ? c : d; if (a) { b("x" + c); }\n'.repeat(5000))) {
      const started = Date.now();
      await rules(language, content);
      expect(Date.now() - started, content.slice(0, 20)).toBeLessThan(4000);
    }
  }, 60000);
});
