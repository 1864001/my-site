const express = require('express');
const path = require('path');
const fs = require('fs');
const session = require('express-session');
const multer = require('multer');

const app = express();
const PORT = 3000;

const DATA_DIR = path.join(__dirname, '../data');
const USER_FILE = path.join(DATA_DIR, 'users.json');
const FORUM_FILE = path.join(DATA_DIR, 'forum.json');
const SURVEY_FILE = path.join(DATA_DIR, 'survey.json');
const AVATAR_DIR = path.join(__dirname, '../public/avatar');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(AVATAR_DIR)) fs.mkdirSync(AVATAR_DIR, { recursive: true });

function initFile(p) {
  if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify([]));
}
initFile(USER_FILE);
initFile(FORUM_FILE);
initFile(SURVEY_FILE);

app.use(session({
  secret: '2904-website-secret-key-2026',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: false, sameSite: 'lax' }
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

function needLogin(req, res, next) {
  if (!req.session?.user) {
    return res.json({ ok: false, msg: '需要登录' });
  }
  next();
}

// ===================== 用户接口 =====================
app.post('/api/register', (req, res) => {
  const { username, password } = req.body;
  const users = JSON.parse(fs.readFileSync(USER_FILE, 'utf8'));
  if (users.find(u => u.username === username)) {
    return res.json({ ok: false, msg: '用户名已存在' });
  }
  users.push({
    username,
    password,
    avatar: '/avatar/default.png'
  });
  fs.writeFileSync(USER_FILE, JSON.stringify(users, null, 2));
  res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const users = JSON.parse(fs.readFileSync(USER_FILE, 'utf8'));
  const u = users.find(x => x.username === username && x.password === password);
  if (!u) return res.json({ ok: false, msg: '账号或密码错误' });
  req.session.user = { username: u.username, avatar: u.avatar };
  res.json({ ok: true, user: req.session.user });
});

app.get('/api/user/info', (req, res) => {
  if (req.session?.user) return res.json({ ok: true, user: req.session.user });
  res.json({ ok: false });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.post('/api/user/rename', needLogin, (req, res) => {
  const { newName } = req.body;
  const users = JSON.parse(fs.readFileSync(USER_FILE, 'utf8'));
  if (users.find(x => x.username === newName)) {
    return res.json({ ok: false, msg: '该用户名已被占用' });
  }
  const u = users.find(x => x.username === req.session.user.username);
  u.username = newName;
  req.session.user.username = newName;
  fs.writeFileSync(USER_FILE, JSON.stringify(users, null, 2));
  res.json({ ok: true });
});

app.post('/api/user/chpass', needLogin, (req, res) => {
  const { oldPass, newPass } = req.body;
  const users = JSON.parse(fs.readFileSync(USER_FILE, 'utf8'));
  const u = users.find(x => x.username === req.session.user.username);
  if (u.password !== oldPass) {
    return res.json({ ok: false, msg: '原密码不正确' });
  }
  u.password = newPass;
  fs.writeFileSync(USER_FILE, JSON.stringify(users, null, 2));
  res.json({ ok: true });
});

const uploadAvatar = multer({ dest: AVATAR_DIR });
app.post('/api/user/avatar', needLogin, uploadAvatar.single('avatar'), (req, res) => {
  if (!req.file) return res.json({ ok: false, msg: '没有上传文件' });
  const users = JSON.parse(fs.readFileSync(USER_FILE, 'utf8'));
  const u = users.find(x => x.username === req.session.user.username);
  u.avatar = '/avatar/' + req.file.filename;
  req.session.user.avatar = u.avatar;
  fs.writeFileSync(USER_FILE, JSON.stringify(users, null, 2));
  res.json({ ok: true, avatar: u.avatar });
});

// ===================== 论坛接口 =====================
app.get('/api/forum/list', (req, res) => {
  const list = JSON.parse(fs.readFileSync(FORUM_FILE, 'utf8'));
  res.json({ ok: true, list });
});

app.get('/api/forum/post/:id', (req, res) => {
  const pid = Number(req.params.id);
  const all = JSON.parse(fs.readFileSync(FORUM_FILE, 'utf8'));
  const post = all.find(p => p.id === pid);
  if (!post) return res.json({ ok: false, msg: '帖子不存在' });
  res.json({ ok: true, post });
});

app.post('/api/forum/create', needLogin, (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) {
    return res.json({ ok: false, msg: '标题和内容不能为空' });
  }
  const all = JSON.parse(fs.readFileSync(FORUM_FILE, 'utf8'));
  all.unshift({
    id: Date.now(),
    title,
    content,
    author: req.session.user.username,
    time: new Date().toLocaleString(),
    reply: []
  });
  fs.writeFileSync(FORUM_FILE, JSON.stringify(all, null, 2));
  res.json({ ok: true });
});

app.post('/api/forum/reply', needLogin, (req, res) => {
  const { pid, text } = req.body;
  const all = JSON.parse(fs.readFileSync(FORUM_FILE, 'utf8'));
  const post = all.find(p => p.id === Number(pid));
  if (!post) return res.json({ ok: false, msg: '帖子不存在' });
  post.reply.push({
    author: req.session.user.username,
    text,
    time: new Date().toLocaleString()
  });
  fs.writeFileSync(FORUM_FILE, JSON.stringify(all, null, 2));
  res.json({ ok: true });
});

app.post('/api/forum/delpost', needLogin, (req, res) => {
  const { pid } = req.body;
  let all = JSON.parse(fs.readFileSync(FORUM_FILE, 'utf8'));
  const idx = all.findIndex(p => p.id === Number(pid));
  if (idx === -1) return res.json({ ok: false, msg: '找不到帖子' });
  if (all[idx].author !== req.session.user.username) {
    return res.json({ ok: false, msg: '只能删除自己的帖子' });
  }
  all.splice(idx, 1);
  fs.writeFileSync(FORUM_FILE, JSON.stringify(all, null, 2));
  res.json({ ok: true });
});

app.post('/api/forum/delreply', needLogin, (req, res) => {
  const { pid, rid } = req.body;
  const all = JSON.parse(fs.readFileSync(FORUM_FILE, 'utf8'));
  const post = all.find(p => p.id === Number(pid));
  if (!post) return res.json({ ok: false, msg: '帖子不存在' });
  if (post.reply[rid]?.author !== req.session.user.username) {
    return res.json({ ok: false, msg: '只能删除自己的回复' });
  }
  post.reply.splice(rid, 1);
  fs.writeFileSync(FORUM_FILE, JSON.stringify(all, null, 2));
  res.json({ ok: true });
});

// ===================== 问卷接口 =====================
app.get('/api/survey/list', needLogin, (req, res) => {
  const list = JSON.parse(fs.readFileSync(SURVEY_FILE, 'utf8'));
  res.json({ ok: true, list });
});

app.get('/api/survey/:id', needLogin, (req, res) => {
  const sid = Number(req.params.id);
  const all = JSON.parse(fs.readFileSync(SURVEY_FILE, 'utf8'));
  const survey = all.find(s => s.id === sid);
  if (!survey) return res.json({ ok: false, msg: '问卷不存在' });
  res.json({ ok: true, survey });
});

app.post('/api/survey/create', needLogin, (req, res) => {
  const { title, desc, questions } = req.body;
  if (!title || !Array.isArray(questions) || questions.length === 0) {
    return res.json({ ok: false, msg: '标题不能为空，至少一道题目' });
  }
  const all = JSON.parse(fs.readFileSync(SURVEY_FILE, 'utf8'));
  all.unshift({
    id: Date.now(),
    title,
    desc,
    author: req.session.user.username,
    time: new Date().toLocaleString(),
    questions,
    answers: []
  });
  fs.writeFileSync(SURVEY_FILE, JSON.stringify(all, null, 2));
  res.json({ ok: true });
});

app.post('/api/survey/submit', needLogin, (req, res) => {
  const { sid, ans } = req.body;
  const all = JSON.parse(fs.readFileSync(SURVEY_FILE, 'utf8'));
  const survey = all.find(s => s.id === Number(sid));
  if (!survey) return res.json({ ok: false, msg: '问卷不存在' });
  survey.answers.push({
    user: req.session.user.username,
    time: new Date().toLocaleString(),
    data: ans
  });
  fs.writeFileSync(SURVEY_FILE, JSON.stringify(all, null, 2));
  res.json({ ok: true });
});

app.post('/api/survey/del', needLogin, (req, res) => {
  const { sid } = req.body;
  let all = JSON.parse(fs.readFileSync(SURVEY_FILE, 'utf8'));
  const idx = all.findIndex(s => s.id === Number(sid));
  if (idx === -1) return res.json({ ok: false, msg: '找不到问卷' });
  if (all[idx].author !== req.session.user.username) {
    return res.json({ ok: false, msg: '只能删除自己创建的问卷' });
  }
  all.splice(idx, 1);
  fs.writeFileSync(SURVEY_FILE, JSON.stringify(all, null, 2));
  res.json({ ok: true });
});

// ===================== 路由拦截：首页可访问，其余需要登录 =====================
const protectedPages = [
  '/forum.html',
  '/post-detail.html',
  '/survey.html',
  '/survey-create.html',
  '/survey-fill.html',
  '/survey-result.html',
  '/cloud.html',
  '/chat.html',
  '/chess.html',
  '/piano.html',
  '/guitar.html',
  '/treehole.html',
  '/calc.html',
  '/hw.html',
  '/hw-submit.html',
  '/hw-check.html',
  '/en-word.html',
  '/poem.html',
  '/phy-lab.html',
  '/chem-lab.html',
  '/bio-lab.html',
  '/draw.html',
  '/music.html',
  '/checkers.html',
  '/profile.html'
];

app.use((req, res, next) => {
  const pathname = req.path;
  if (protectedPages.includes(pathname)) {
    if (!req.session?.user) {
      return res.redirect('/');
    }
  }
  next();
});

app.use(express.static(path.join(__dirname, '../public')));
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(PORT, () => {
  console.log(`✅ 2904官网运行在 http://localhost:${PORT}`);
});
