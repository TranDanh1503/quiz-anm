'use strict';

const { topics, questions, retiredQuestions = [], terms } = window.quizBank;
const questionById = new Map([...questions, ...retiredQuestions].map(question => [question.id, question]));
const replacementById = new Map(retiredQuestions.map(question => [question.id, question.replacementId]));
const topicById = new Map(topics.map(topic => [topic.id, topic.name]));
const storageKey = 'quiz-anm-v3';
const quickCount = 10;
const examCount = 40;
const examMinutes = 45;
const app = document.querySelector('#app');
const main = document.querySelector('#main');
const announcement = document.querySelector('#announcement');
const submitDialog = document.querySelector('#submit-dialog');
const routes = new Set(['home', 'quick', 'exam', 'all', 'practice', 'test', 'cards']);
const modeNames = {
  quick: 'Ôn nhanh', all: 'Ôn tất cả', allRandom: 'Ôn tất cả ngẫu nhiên',
  retry: 'Luyện câu sai', exam: 'Thi thử',
};
const numberFormat = new Intl.NumberFormat('vi-VN');
let storageAvailable = true;
let activeRoute;
let state = readState();

function emptyState() {
  return {
    seen: {}, wrong: {}, learned: {}, quick: null, exam: null, all: null, allRandom: null, retry: null,
    activePractice: 'quick', latest: null, cards: { index: 0, reverse: false, revealed: false, attempt: null },
  };
}

function readState() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ??
      localStorage.getItem('quiz-anm-v2') ?? localStorage.getItem('quiz-anm-v1'));
    const saved = { ...emptyState(), ...stored };
    mergeQuestionProgress(saved);
    for (const mode of ['all', 'allRandom']) {
      const session = saved[mode];
      if (!session) continue;
      removeDuplicatesFromFullSession(session);
      const existing = new Set(session.ids);
      const added = questions.filter(question => !existing.has(question.id));
      if (!added.length) continue;
      if (session.finished) {
        session.index = session.ids.length;
        session.finished = false;
      }
      session.ids.push(...(mode === 'allRandom' ? sampleQuestions(added) : added.map(question => question.id)));
    }
    return saved;
  } catch {
    return emptyState();
  }
}

function mergeQuestionProgress(saved) {
  const previouslySeen = { ...saved.seen };
  for (const [id, replacementId] of replacementById) {
    if (previouslySeen[id] && !previouslySeen[replacementId]) {
      if (!saved.wrong[id]) delete saved.wrong[replacementId];
      else if (!saved.seen[replacementId]) saved.wrong[replacementId] = true;
      saved.seen[replacementId] = true;
    }
    delete saved.seen[id];
    delete saved.wrong[id];
  }
}

function removeDuplicatesFromFullSession(session) {
  if (!session.ids.some(id => replacementById.has(id))) return;
  const index = session.ids.slice(0, session.index).filter(id => !replacementById.has(id)).length;
  session.ids = session.ids.filter(id => !replacementById.has(id));
  session.index = Math.max(0, Math.min(index, session.ids.length - 1));
  for (const [id, replacementId] of replacementById) {
    if (session.answers[id] === questionById.get(id).correct &&
      !Object.hasOwn(session.answers, replacementId)) {
      session.answers[replacementId] = questionById.get(replacementId).correct;
    }
    delete session.answers[id];
  }
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    storageAvailable = false;
    document.querySelector('#storage-note').textContent = 'Chỉ lưu trong phiên này';
  }
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function icon(name) {
  return '<span aria-hidden="true" class="icon icon-' + name + '"></span>';
}

function button(label, action, options = {}) {
  const { type = 'secondary', value, disabled = false, trailing = '', leading = '' } = options;
  return '<button type="button" class="button button-' + type + '" data-action="' + action + '"' +
    (value === undefined ? '' : ' data-value="' + escapeText(value) + '"') +
    (disabled ? ' disabled' : '') + '>' + leading + '<span>' + label + '</span>' + trailing + '</button>';
}

function linkButton(label, route, type = 'secondary') {
  return '<a class="button button-' + type + '" href="#' + route + '">' + label + '</a>';
}

function progressBar(done, total, label) {
  const ratio = Math.min(100, total ? done / total * 100 : 0);
  return '<div class="progress-track" role="progressbar" aria-label="' + label +
    '" aria-valuemin="0" aria-valuenow="' + done + '" aria-valuemax="' + total +
    '"><div style="--progress:' + ratio + '%"></div></div>';
}

function navigate(route) {
  if (location.hash === '#' + route) render(true);
  else location.hash = route;
}

function showPage(title, description, content, back = 'home', backText = 'Tổng quan') {
  return '<div class="inner-page"><a class="back-link" href="#' + back + '">' +
    icon('left') + backText + '</a><header class="page-heading"><h1>' + title + '</h1><p>' +
    description + '</p></header>' + content + '</div>';
}

function practiceRoute(mode) {
  if (mode === 'allRandom') return 'all';
  if (mode === 'retry') return 'home';
  return mode;
}

function resumeLabel() {
  const latest = state.latest;
  if (latest === 'cards' && Object.keys(state.learned).length < terms.length) return 'Thuật ngữ';
  if (modeNames[latest] && state[latest] && !state[latest].finished) return modeNames[latest];
  return '';
}

function modeCard(name, title, detail, description, action) {
  const modeIcon = { quick: 'bolt', exam: 'timer', all: 'layers' };
  return '<a href="#' + name + '" class="mode-card mode-' + name + '">' +
    '<div class="mode-card-top"><span class="mode-icon">' + icon(modeIcon[name]) +
    '</span><span class="mode-detail">' + detail + '</span></div>' +
    '<h3>' + title + '</h3><p>' + description + '</p>' +
    '<span class="mode-link">' + action + icon('right') + '</span></a>';
}

function progressSummary() {
  const seen = Object.keys(state.seen).length;
  const learned = Object.keys(state.learned).length;
  const wrong = Object.keys(state.wrong).length;
  return '<section class="progress-section" aria-labelledby="progress-title">' +
    '<div class="section-heading"><h2 id="progress-title">Tiến độ của bạn</h2><span class="section-note">' +
    numberFormat.format(seen + learned) + ' / ' + (questions.length + terms.length) + ' mục đã ôn</span></div>' +
    '<div class="progress-card">' +
    '<div class="progress-item"><div class="progress-label"><span>Trắc nghiệm</span><strong>' +
    seen + '<span> / ' + questions.length + '</span></strong></div>' +
    progressBar(seen, questions.length, 'Trắc nghiệm đã ôn') + '</div>' +
    '<div class="progress-item"><div class="progress-label"><span>Thuật ngữ</span><strong>' +
    learned + '<span> / ' + terms.length + '</span></strong></div>' +
    progressBar(learned, terms.length, 'Thuật ngữ đã ôn') + '</div>' +
    (wrong ? '<div class="wrong-link">' + button('Luyện ' + wrong + ' câu sai', 'retry-saved', { trailing: icon('right') }) + '</div>' : '') +
    '</div></section>';
}

function home() {
  const resume = resumeLabel();
  return '<header class="dashboard-heading"><div><h1>Ôn tập An ninh mạng</h1>' +
    '<p>Trắc nghiệm và thuật ngữ từ bộ tài liệu của bạn.</p></div>' +
    '<span class="library-count">' + icon('layers') + '<span>' + questions.length +
    ' câu hỏi <span class="count-dot">·</span> ' + terms.length + ' thuật ngữ</span></span></header>' +
    '<section class="hero" aria-labelledby="hero-title"><div class="hero-content">' +
    '<h2 id="hero-title">' + (resume ? 'Tiếp tục ôn tập' : 'Bắt đầu lượt ôn đầu tiên') + '</h2>' +
    '<p>' + (resume ? 'Đang ôn dở: ' + resume + '. Tiếp tục từ chỗ bạn đã dừng.' :
      'Làm một lượt 10 câu để xem bạn đã nắm được những gì.') + '</p>' +
    (resume ? button('Tiếp tục ôn', 'resume-latest', { type: 'hero', trailing: icon('right') }) :
      '<a class="button button-hero" href="#quick">Bắt đầu ôn nhanh' + icon('right') + '</a>') + '</div>' +
    '<div class="hero-art" aria-hidden="true"><i class="orbit orbit-one"></i><i class="orbit orbit-two"></i>' +
    '<i class="orbit orbit-three"></i><i class="art-dot dot-one"></i><i class="art-dot dot-two"></i>' +
    '<i class="art-dot dot-three"></i><i class="art-plus plus-one"></i><i class="art-plus plus-two"></i>' +
    '<div class="hero-shield"><div class="shield-trim"><div class="shield-face"></div></div>' +
    '<span class="shield-check"></span></div></div></section>' +
    '<section class="modes-section" aria-labelledby="modes-title"><div class="section-heading">' +
    '<h2 id="modes-title">Chế độ ôn tập</h2></div><div class="mode-grid">' +
    modeCard('quick', 'Ôn nhanh', 'Tối đa 10 câu', 'Chọn chủ đề và biết đúng sai ngay sau mỗi câu.', 'Chọn chủ đề') +
    modeCard('exam', 'Thi thử', examCount + ' câu · ' + examMinutes + ' phút',
      'Làm đề ngẫu nhiên có đồng hồ, xem điểm sau khi nộp.', 'Vào thi thử') +
    modeCard('all', 'Ôn tất cả', 'Toàn bộ tài liệu', 'Ôn đủ câu hỏi và thuật ngữ, lưu lại chỗ đang dở.', 'Mở bộ ôn') +
    '</div></section>' + progressSummary();
}

function topicCard(id, name, count) {
  return '<button type="button" class="topic-card" data-action="start-quick" data-value="' + id + '">' +
    '<span><strong>' + name + '</strong><small>' + count + ' câu trong ngân hàng</small></span>' +
    icon('right') + '</button>';
}

function quickSetup() {
  let resume = '';
  if (state.quick && !state.quick.finished) {
    resume = '<div class="resume-panel"><div><strong>Lượt ôn đang làm</strong><p>' +
      Object.keys(state.quick.answers).length + ' / ' + state.quick.ids.length + ' câu đã trả lời</p></div>' +
      button('Tiếp tục', 'open-practice', { value: 'quick', type: 'primary', trailing: icon('right') }) + '</div>';
  }
  const mixed = topicCard('mixed', 'Tất cả chủ đề', questions.length);
  const byTopic = topics.map(topic =>
    topicCard(topic.id, topic.name, questions.filter(question => question.topic === topic.id).length)
  ).join('');
  return showPage('Ôn nhanh', 'Chọn một chủ đề để làm tối đa 10 câu ngẫu nhiên.',
    resume + '<div class="topic-grid">' + mixed + byTopic + '</div>');
}

function examSetup() {
  const session = state.exam;
  const actions = session && !session.finished ?
    linkButton('Tiếp tục làm bài', 'test', 'primary') :
    button(session ? 'Bắt đầu đề mới' : 'Bắt đầu thi thử', 'start-exam', { type: 'primary', trailing: icon('right') }) +
    (session ? linkButton('Xem kết quả gần nhất', 'test') : '');
  return showPage('Thi thử', 'Làm đề ngẫu nhiên và xem kết quả sau khi nộp bài.',
    '<div class="setup-card"><div class="setup-icon">' + icon('timer') + '</div><h2>' +
    (session && !session.finished ? 'Bài thi đang làm' : 'Đề thi thử An ninh mạng') +
    '</h2><dl class="settings-list"><div><dt>Số câu</dt><dd>' + examCount +
    ' câu</dd></div><div><dt>Thời gian</dt><dd>' + examMinutes +
    ' phút</dd></div></dl><p>Trong lúc làm, bạn có thể đánh dấu câu để quay lại. Hết giờ, app tự nộp bài.</p>' +
    '<div class="action-row">' + actions + '</div></div>');
}

function allOrderOption(mode, title) {
  const session = state[mode];
  const inProgress = session && !session.finished;
  const completed = Object.keys(session?.answers || {}).length;
  const label = inProgress ? 'Tiếp tục' : session ? 'Ôn lại' : 'Bắt đầu';
  return '<section class="order-choice" aria-labelledby="order-' + mode + '"><div>' +
    '<h3 id="order-' + mode + '">' + title + '</h3><p>' + completed + ' / ' + questions.length +
    ' câu đã làm</p></div>' +
    button(label, inProgress ? 'open-practice' : 'start-all',
      { value: mode, type: mode === 'allRandom' ? 'primary' : 'secondary', trailing: icon('right') }) +
    '</section>';
}

function allSetup() {
  const learned = Object.keys(state.learned).length;
  return showPage('Ôn tất cả', 'Ôn trọn bộ câu hỏi và thuật ngữ trong tài liệu.',
    '<div class="option-grid"><section class="setup-card"><div class="setup-icon">' + icon('layers') +
    '</div><h2>Trắc nghiệm</h2><p>Làm đủ ' + questions.length + ' câu theo thứ tự bạn chọn.</p>' +
    '<div class="order-choices">' + allOrderOption('all', 'Theo thứ tự tài liệu') +
    allOrderOption('allRandom', 'Trộn ngẫu nhiên') + '</div></section>' +
    '<section class="setup-card"><div class="setup-icon setup-icon-mint">' + icon('cards') +
    '</div><h2>Thuật ngữ</h2><p>' + learned + ' / ' + terms.length + ' thẻ đã lật.</p>' +
    progressBar(learned, terms.length, 'Tiến độ thuật ngữ') + '<div class="action-row">' +
    button(learned ? 'Tiếp tục flashcard' : 'Mở flashcard', 'open-cards', { type: 'primary', trailing: icon('right') }) +
    '</div></section></div>');
}

function newSession(ids, topic = 'mixed') {
  return { ids, topic, index: 0, answers: {}, flagged: {}, finished: false };
}

function sampleQuestions(source, count = source.length) {
  const ids = source.map(question => question.id);
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, count);
}

function updateProgress(question, answer) {
  const id = replacementById.get(question.id) ?? question.id;
  state.seen[id] = true;
  if (answer === question.correct) delete state.wrong[id];
  else state.wrong[id] = true;
}

function startPractice(mode, session) {
  state[mode] = session;
  openPractice(mode);
}

function openPractice(mode) {
  state.activePractice = mode;
  state.latest = mode;
  save();
  navigate('practice');
}

function answerClass(question, index, selected, graded) {
  if (graded && index === question.correct) return ' is-correct';
  if (graded && selected === index) return ' is-incorrect';
  return selected === index ? ' is-selected' : '';
}

function questionOptions(question, selected, mode, graded, review = false) {
  return '<div class="answers" aria-label="Các lựa chọn">' + question.options.map((text, index) => {
    const status = answerClass(question, index, selected, graded);
    const label = String.fromCharCode(65 + index);
    const mark = status === ' is-correct' ? '<span class="answer-status">' + icon('check') +
      '<span class="visually-hidden">Đáp án đúng</span></span>' : status === ' is-incorrect' ?
      '<span class="answer-status">' + icon('cross') + '<span class="visually-hidden">Đáp án bạn chọn sai</span></span>' : '';
    const body = '<span class="answer-letter">' + label + '</span><span class="answer-copy">' +
      escapeText(text) + '</span>' + mark;
    if (review) return '<div class="answer' + status + '">' + body + '</div>';
    return '<button type="button" class="answer' + status + '" data-action="answer" data-value="' + index +
      '" data-mode="' + mode + '" aria-pressed="' + (selected === index) + '"' +
      (graded ? ' aria-disabled="true"' : '') + '>' + body + '</button>';
  }).join('') + '</div>';
}

function examClock(session) {
  const seconds = Math.max(0, Math.ceil((session.deadline - Date.now()) / 1000));
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

function examNavigator(session) {
  return '<aside class="question-navigator" aria-label="Đi đến câu hỏi"><h2>Các câu hỏi</h2><div class="question-grid">' +
    session.ids.map((id, index) => {
      const answered = Object.hasOwn(session.answers, id);
      const flagged = Boolean(session.flagged[id]);
      return '<button type="button" class="question-jump' + (answered ? ' is-answered' : '') +
        (flagged ? ' is-flagged' : '') + '" data-action="jump-exam" data-value="' + index +
        '" aria-label="Câu ' + (index + 1) + (answered ? ', đã trả lời' : ', chưa trả lời') +
        (flagged ? ', được đánh dấu' : '') + '"' + (index === session.index ? ' aria-current="step"' : '') +
        '>' + (index + 1) + '</button>';
    }).join('') +
    '</div><div class="navigator-legend"><span><i></i>Đã trả lời</span><span><i></i>Đánh dấu</span></div></aside>';
}

function assessment(mode, session) {
  const isExam = mode === 'exam';
  const question = questionById.get(session.ids[session.index]);
  const selected = session.answers[question.id];
  const isAnswered = selected !== undefined;
  const total = session.ids.length;
  const last = session.index === total - 1;
  const answered = Object.keys(session.answers).length;
  const back = practiceRoute(mode);
  const section = '<div class="assessment' + (isExam ? ' with-navigator' : '') + '">' +
    '<section class="question-panel"><div class="question-meta"><span>' +
    escapeText(topicById.get(question.topic)) + '</span><span>Câu ' + (session.index + 1) + ' / ' + total +
    '</span></div>' + progressBar(answered, total, 'Số câu đã trả lời') +
    '<h2 id="question-title" class="question-title" tabindex="-1">' + escapeText(question.prompt) + '</h2>' +
    questionOptions(question, selected, mode, !isExam && isAnswered) +
    '<div class="assessment-actions">' + button('Câu trước', 'previous', { disabled: session.index === 0, leading: icon('left') }) +
    '<div class="assessment-next">' +
    (isExam ? button(session.flagged[question.id] ? 'Bỏ đánh dấu' : 'Đánh dấu', 'flag', { leading: icon('flag') }) : '') +
    (isExam && last ? button('Nộp bài', 'request-submit', { type: 'primary' }) :
      button(last ? 'Xem kết quả' : 'Câu tiếp', 'next', { type: 'primary', disabled: !isExam && !isAnswered, trailing: icon('right') })) +
    '</div></div></section>' + (isExam ? examNavigator(session) : '') + '</div>';
  return showPage(modeNames[mode],
    isExam ? 'Đã trả lời ' + answered + ' / ' + total + ' câu.' :
      escapeText(mode === 'quick' && session.topic !== 'mixed' ? topicById.get(session.topic) : 'Đã trả lời ' + answered + ' / ' + total + ' câu.'),
    (isExam ? '<div class="test-controls"><span class="test-timer">' + icon('timer') +
      '<span class="visually-hidden">Thời gian còn lại</span><strong id="countdown">' + examClock(session) +
      '</strong></span>' + button('Nộp bài', 'request-submit') + '</div>' : '') + section,
    back, mode === 'retry' ? 'Tổng quan' : 'Quay lại');
}

function results(mode, session) {
  const correct = session.ids.filter(id => session.answers[id] === questionById.get(id).correct).length;
  const answered = Object.keys(session.answers).length;
  const wrong = answered - correct;
  const unanswered = session.ids.length - answered;
  const percent = Math.round(correct / session.ids.length * 100);
  const back = practiceRoute(mode);
  const primary = wrong ? button('Làm lại câu sai', 'retry-current', { type: 'primary', value: mode }) :
    linkButton('Về tổng quan', 'home', 'primary');
  const review = session.ids.map((id, index) => {
    const question = questionById.get(id);
    const selected = session.answers[id];
    const category = selected === question.correct ? ['correct', 'Đúng'] :
      selected === undefined ? ['unanswered', 'Chưa trả lời'] : ['incorrect', 'Sai'];
    return '<details class="review-item"><summary><span class="review-number">' + (index + 1) +
      '</span><span class="review-prompt">' + escapeText(question.prompt) + '</span>' +
      '<span class="review-status status-' + category[0] + '">' + category[1] + '</span></summary>' +
      questionOptions(question, selected, mode, true, true) + '</details>';
  }).join('');
  return showPage('Kết quả ' + modeNames[mode].toLowerCase(),
    session.timedOut ? 'Đã tự nộp bài khi hết giờ.' : 'Mở từng câu bên dưới để xem đáp án.',
    '<section class="score-card" aria-label="Điểm"><div class="score-ring" style="--score:' + percent + '%"><div>' +
    '<strong>' + correct + ' / ' + session.ids.length + '</strong><span>Số câu đúng</span></div></div>' +
    '<div class="score-body"><dl class="score-list"><div><dt>Đúng</dt><dd>' + correct +
    '</dd></div><div><dt>Sai</dt><dd>' + wrong + '</dd></div>' +
    (unanswered ? '<div><dt>Chưa trả lời</dt><dd>' + unanswered + '</dd></div>' : '') +
    '</dl><div class="action-row">' + primary + '</div></div></section>' +
    '<section class="review-list"><h2>Xem lại đáp án</h2>' + review + '</section>', back, 'Quay lại');
}

function cardSides(term, reverse) {
  if (reverse && term.reverse) return { front: term.answer, back: term.shortAnswer || term.prompt };
  return { front: term.prompt, back: term.answer };
}

function normalizeTerm(text) {
  return text.normalize('NFKC').toLocaleLowerCase('vi').replace(/[\s,;()‐‑–—-]/gu, '');
}

function matchesTerm(value, answer) {
  const normalized = normalizeTerm(value);
  const alternatives = [answer];
  for (const option of answer.split(';')) {
    const parenthetical = option.match(/^(.+?)\s*\(([^()]+)\)\s*$/u);
    if (parenthetical) alternatives.push(parenthetical[1], parenthetical[2]);
    else alternatives.push(option);
  }
  return normalized !== '' && alternatives.some(option => normalizeTerm(option) === normalized);
}

function cardAnswerForm(attempt, answer) {
  const grade = attempt ? (attempt.correct ? 'correct' : 'incorrect') : '';
  const feedback = attempt ?
    '<p id="term-feedback" class="term-feedback" tabindex="-1"><strong class="term-grade ' +
    grade + '">' + (attempt.correct ? 'Đúng' : 'Sai') + '</strong>' +
    (attempt.correct ? '' : '<span>Đáp án đúng là <strong class="term-correct-answer">' +
      escapeText(answer) + '</strong></span>') + '</p>' : '';
  return '<form id="term-answer-form" class="term-answer-form">' +
    '<label for="term-answer">Đáp án của bạn</label><div class="term-answer-row">' +
    '<input id="term-answer" name="term-answer" type="text" required maxlength="250" ' +
    'autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="done"' +
    (attempt ? ' readonly class="is-' + grade + '" aria-describedby="term-feedback" value="' +
      escapeText(attempt.value) + '"' : '') + '>' +
    (attempt ? '' : '<button type="submit" class="button button-primary">Kiểm tra</button>') +
    '</div>' + feedback + '</form>';
}

function flashcards() {
  const { index, reverse, revealed, attempt } = state.cards;
  const { front, back } = cardSides(terms[index], reverse);
  const learned = Object.keys(state.learned).length;
  return showPage('Thuật ngữ', 'Gõ đáp án rồi nhấn Enter, hoặc lật thẻ để xem.',
    '<section class="flashcard-panel"><div class="flashcard-meta"><span>Thẻ ' + (index + 1) + ' / ' +
    terms.length + '</span><span>' + learned + ' đã ôn</span></div>' +
    progressBar(learned, terms.length, 'Số thẻ đã ôn') +
    '<div class="flashcard' + (revealed ? ' is-revealed' : '') + '"><span>' +
    (revealed ? 'Đáp án' : 'Mặt trước') + '</span><strong id="flashcard-text" tabindex="-1">' +
    escapeText(revealed ? back : front) + '</strong></div>' +
    (revealed && !attempt ? '' : cardAnswerForm(attempt, back)) +
    '<div class="flashcard-actions">' + button('Thẻ trước', 'card-previous', { disabled: index === 0, leading: icon('left') }) +
    button(revealed ? 'Xem mặt trước' : 'Lật thẻ', 'flip', { type: 'primary' }) +
    button('Thẻ tiếp', 'card-next', { disabled: index === terms.length - 1, trailing: icon('right') }) + '</div>' +
    '<button type="button" class="text-button" data-action="reverse" aria-pressed="' + reverse + '">' +
    icon('swap') + (reverse ? 'Chiều đảo đang bật' : 'Đảo chiều từ viết tắt') + '</button></section>', 'all', 'Ôn tất cả');
}

function finish(session, mode, timedOut = false) {
  if (mode === 'exam') {
    for (const [id, answer] of Object.entries(session.answers)) updateProgress(questionById.get(Number(id)), answer);
  }
  session.finished = true;
  session.timedOut = timedOut;
  save();
}

function restoreFocus(previous) {
  if (!previous?.dataset.action) return;
  const match = [...app.querySelectorAll('[data-action]')].find(node =>
    node.dataset.action === previous.dataset.action && node.dataset.value === previous.dataset.value);
  if (match && !match.disabled) match.focus({ preventScroll: true });
}

function render(resetPosition = false, heading = false) {
  const previous = document.activeElement;
  const hash = location.hash.slice(1);
  activeRoute = routes.has(hash) ? hash : 'home';
  const session = state[activeRoute === 'test' ? 'exam' : state.activePractice];
  const mode = activeRoute === 'test' ? 'exam' : state.activePractice;
  const pages = { home, quick: quickSetup, exam: examSetup, all: allSetup, cards: flashcards };
  if (activeRoute === 'test' || activeRoute === 'practice') {
    app.innerHTML = session ? (session.finished ? results(mode, session) : assessment(mode, session)) :
      (mode === 'exam' ? examSetup() : quickSetup());
  } else {
    app.innerHTML = pages[activeRoute]();
  }
  const nav = { test: 'exam', practice: practiceRoute(state.activePractice), cards: 'all' };
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === (nav[activeRoute] || activeRoute)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (resetPosition || heading) {
    window.scrollTo(0, 0);
    const focusTarget = heading ? document.querySelector('#question-title, #flashcard-text') : null;
    (focusTarget || main).focus({ preventScroll: true });
  } else restoreFocus(previous);
}

function handleAnswer(control) {
  const { mode, value } = control.dataset;
  const session = state[mode];
  if (!session || session.finished) return;
  const question = questionById.get(session.ids[session.index]);
  const index = Number(value);
  if (mode !== 'exam' && Object.hasOwn(session.answers, question.id)) return;
  session.answers[question.id] = index;
  if (mode !== 'exam') {
    updateProgress(question, index);
    announcement.textContent = index === question.correct ? 'Đúng.' :
      'Sai. Đáp án đúng là ' + String.fromCharCode(65 + question.correct) + '.';
  }
  state.latest = mode;
  save();
  render();
}

function openCards() {
  state.latest = 'cards';
  save();
  navigate('cards');
}

function retryQuestions(ids) {
  if (ids.length) startPractice('retry', newSession(ids));
}

function moveQuestion(action, value) {
  const mode = activeRoute === 'test' ? 'exam' : state.activePractice;
  const session = state[mode];
  if (!session || session.finished) return;
  const questionId = session.ids[session.index];
  if (action === 'flag') {
    if (session.flagged[questionId]) delete session.flagged[questionId];
    else session.flagged[questionId] = true;
  } else if (action === 'next' && session.index === session.ids.length - 1) {
    finish(session, mode);
  } else {
    const target = action === 'jump-exam' ? Number(value) : session.index + (action === 'next' ? 1 : -1);
    session.index = Math.min(session.ids.length - 1, Math.max(0, target));
  }
  save();
  render(session.finished, !session.finished && action !== 'flag');
}

function moveCard(action) {
  const card = state.cards;
  const term = terms[card.index];
  const continueTyping = action === 'card-next' && Boolean(card.attempt);
  if (action === 'flip') {
    card.revealed = !card.revealed;
    if (card.revealed) state.learned[term.id] = true;
    announcement.textContent = card.revealed ? cardSides(term, card.reverse).back : 'Đã trở lại mặt trước.';
  } else {
    card.revealed = false;
    card.attempt = null;
    if (action === 'reverse') card.reverse = !card.reverse;
    else card.index += action === 'card-next' ? 1 : -1;
  }
  state.latest = 'cards';
  save();
  render(false, action === 'card-next' || action === 'card-previous');
  if (continueTyping) document.querySelector('#term-answer')?.focus();
}

function checkTypedTerm(input) {
  const card = state.cards;
  if (card.revealed || card.attempt) return;
  const value = input.value.trim();
  if (!normalizeTerm(value)) {
    input.setCustomValidity('Nhập đáp án để kiểm tra.');
    input.reportValidity();
    return;
  }
  const term = terms[card.index];
  const { back } = cardSides(term, card.reverse);
  const correct = matchesTerm(value, back);
  card.attempt = { value, correct };
  state.learned[term.id] = true;
  state.latest = 'cards';
  save();
  render();
  announcement.textContent = correct ? 'Đúng.' : 'Sai. Đáp án đúng là ' + back + '.';
  const next = app.querySelector('[data-action="card-next"]:not(:disabled)');
  (next || document.querySelector('#term-feedback'))?.focus();
}

const actions = {
  'skip-main': () => main.focus(),
  'start-quick': control => {
    const topic = control.dataset.value;
    const source = topic === 'mixed' ? questions : questions.filter(question => question.topic === topic);
    if (state.quick && !state.quick.finished && state.quick.topic === topic) openPractice('quick');
    else startPractice('quick', newSession(sampleQuestions(source, quickCount), topic));
  },
  'start-exam': () => {
    state.exam = newSession(sampleQuestions(questions, examCount));
    state.exam.deadline = Date.now() + examMinutes * 60_000;
    state.latest = 'exam';
    save();
    navigate('test');
  },
  'start-all': control => {
    const random = control.dataset.value === 'allRandom';
    const ids = random ? sampleQuestions(questions) : questions.map(question => question.id);
    startPractice(random ? 'allRandom' : 'all', newSession(ids));
  },
  'open-practice': control => openPractice(control.dataset.value),
  'open-cards': openCards,
  'resume-latest': () => {
    if (state.latest === 'exam') navigate('test');
    else if (state.latest === 'cards') openCards();
    else openPractice(state.latest);
  },
  'retry-saved': () => retryQuestions(Object.keys(state.wrong).map(Number)),
  'retry-current': control => {
    const session = state[control.dataset.value];
    retryQuestions(session.ids.filter(id => Object.hasOwn(session.answers, id) &&
      session.answers[id] !== questionById.get(id).correct));
  },
  answer: handleAnswer,
  'request-submit': () => {
    const blanks = state.exam.ids.length - Object.keys(state.exam.answers).length;
    document.querySelector('#submit-note').textContent = blanks ?
      'Bạn còn ' + blanks + ' câu chưa trả lời.' : 'Bạn đã trả lời tất cả các câu trong đề.';
    submitDialog.returnValue = 'cancel';
    submitDialog.showModal();
  },
};

for (const action of ['previous', 'next', 'jump-exam', 'flag']) actions[action] = control => moveQuestion(action, control.dataset.value);
for (const action of ['flip', 'reverse', 'card-previous', 'card-next']) actions[action] = () => moveCard(action);

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  event.preventDefault();
  if (control.getAttribute('aria-disabled') !== 'true') actions[control.dataset.action]?.(control);
});

document.addEventListener('submit', event => {
  if (event.target.id !== 'term-answer-form') return;
  event.preventDefault();
  checkTypedTerm(event.target.elements.namedItem('term-answer'));
});

document.addEventListener('input', event => {
  if (event.target.id === 'term-answer') event.target.setCustomValidity('');
});

submitDialog.addEventListener('close', () => {
  if (submitDialog.returnValue !== 'submit' || !state.exam || state.exam.finished) return;
  finish(state.exam, 'exam');
  render(true);
});

function updateExamTimer() {
  const session = state.exam;
  if (!session || session.finished) return;
  if (Date.now() >= session.deadline) {
    if (submitDialog.open) submitDialog.close('cancel');
    finish(session, 'exam', true);
    if (activeRoute) render(activeRoute === 'test');
    return;
  }
  const timer = document.querySelector('#countdown');
  if (timer) {
    timer.textContent = examClock(session);
    timer.parentElement.classList.toggle('is-urgent', session.deadline - Date.now() <= 60_000);
  }
}

window.addEventListener('hashchange', () => render(true));
window.addEventListener('storage', event => {
  if (event.key !== storageKey) return;
  state = readState();
  updateExamTimer();
  render();
});
save();
updateExamTimer();
render();
window.setInterval(updateExamTimer, 500);
