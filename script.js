// Enhanced Calculator with Deg/Rad toggle and Factorial/Gamma
const display = document.getElementById('display');
const subDisplay = document.getElementById('subDisplay');
const keys = document.getElementById('keys');
const historyList = document.getElementById('historyList');
const historyPanel = document.getElementById('historyPanel');
const historyToggle = document.getElementById('historyToggle');
const clearHistoryBtn = document.getElementById('clearHistory');
const themeToggle = document.getElementById('themeToggle');
const angleToggle = document.getElementById('angleToggle');

let expression = '';
let memory = 0;
let history = [];
let angleMode = 'deg'; // 'deg' or 'rad'

// Initialization: load from localStorage
function loadState() {
  const mem = localStorage.getItem('calc_memory');
  memory = mem ? Number(mem) : 0;
  const hist = localStorage.getItem('calc_history');
  history = hist ? JSON.parse(hist) : [];
  const theme = localStorage.getItem('calc_theme');
  if (theme) document.documentElement.setAttribute('data-theme', theme);
  else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  const angle = localStorage.getItem('calc_angle');
  if (angle === 'rad') angleMode = 'rad';
  else angleMode = 'deg';
  updateAngleUI();
  renderHistory();
}
loadState();

function saveState() {
  localStorage.setItem('calc_memory', String(memory));
  localStorage.setItem('calc_history', JSON.stringify(history.slice(0, 200))); // cap history
  localStorage.setItem('calc_angle', angleMode);
}

// helpers
function updateDisplay() {
  display.textContent = expression || '0';
  subDisplay.textContent = ''; // used for transient messages
}

function showError(msg) {
  subDisplay.textContent = msg;
  display.textContent = msg;
  setTimeout(() => {
    expression = '';
    updateDisplay();
  }, 1400);
}

// sanitize & evaluate expression with function mapping, degrees/radians and gamma/factorial support
function safeEvaluate(expr) {
  if (!expr || !expr.trim()) return { value: '' };
  // Replace visual symbols with JS
  let jsExpr = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/%/g, '%');

  // handle percent: replace "number%" with (number/100)
  jsExpr = jsExpr.replace(/(\d+(\.\d+)?)%/g, '($1/100)');

  // caret ^ -> exponentiation **
  jsExpr = jsExpr.replace(/\^/g, '**');

  // Factorial postfix handling:
  // Replace parenthesized groups followed by !, and numeric literals followed by !
  // Do repeated passes to handle nested parentheses like ( (2+1) )!
  let prev;
  do {
    prev = jsExpr;
    // parenthesized group e.g. (2+3)!
    jsExpr = jsExpr.replace(/(\([^\(\)]+\))!/g, '(__gamma(($1)+1))');
    // plain numbers e.g. 5!
    jsExpr = jsExpr.replace(/(\d+(\.\d+)?)!/g, '(__gamma(($1)+1))');
  } while (jsExpr !== prev);

  // Map trig and scientific functions to internal helpers: __sin, __cos, __tan, __sqrt, __ln, __log10, __exp
  // We'll define these helpers inside the Function() body, with angle handling based on angleMode
  jsExpr = jsExpr.replace(/sin\s*\(/g, '__sin(');
  jsExpr = jsExpr.replace(/cos\s*\(/g, '__cos(');
  jsExpr = jsExpr.replace(/tan\s*\(/g, '__tan(');
  jsExpr = jsExpr.replace(/sqrt\s*\(/g, 'Math.sqrt(');
  jsExpr = jsExpr.replace(/ln\s*\(/g, 'Math.log(');
  jsExpr = jsExpr.replace(/log10\s*\(/g, 'Math.log10(');
  jsExpr = jsExpr.replace(/exp\s*\(/g, 'Math.exp(');
  jsExpr = jsExpr.replace(/gamma\s*\(/g, '__gamma(');

  // Basic safety check: allow digits, operators, parentheses, decimal, percent-parentheses, underscores, letters used in mapped helpers
  // We'll allow letters, digits, spaces, punctuation commonly used, and underscore for helper names.
  if (!/^[0-9+\-*/().,\s%_a-zA-Z!*]+$/.test(jsExpr)) {
    return { error: 'Invalid characters' };
  }

  // Build helper functions and evaluate with Function constructor.
  // Embed the angle mode boolean into the function body to avoid external references.
  const DEG = angleMode === 'deg';
  const helperFns = `
    "use strict";
    // Angle handling
    const __deg = ${DEG};
    const __toRad = (x) => (__deg ? x * Math.PI / 180 : x);
    const __sin = (x) => Math.sin(__toRad(Number(x)));
    const __cos = (x) => Math.cos(__toRad(Number(x)));
    const __tan = (x) => Math.tan(__toRad(Number(x)));
    // Gamma (Lanczos approximation)
    function __gamma(z) {
      z = Number(z);
      const p = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
        771.32342877765313, -176.61502916214059, 12.507343278686905,
        -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
      const g = 7;
      if (isNaN(z)) return NaN;
      if (z < 0.5) {
        // Reflection formula
        return Math.PI / (Math.sin(Math.PI * z) * __gamma(1 - z));
      }
      z -= 1;
      let x = p[0];
      for (let i = 1; i < p.length; i++) {
        x += p[i] / (z + i);
      }
      const t = z + g + 0.5;
      return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
    }
    // Provide factorial-like function (for integers could use gamma(n+1))
    const __fact = (n) => __gamma(Number(n) + 1);
    // Ensure Math.log10 exists
    if (!Math.log10) Math.log10 = (x) => Math.log(x) / Math.LN10;
  `;

  // Evaluate safely
  try {
    // Quick division-by-zero heuristic: check for /0 with no decimal or parentheses right after; still rely on runtime check too
    // Evaluate expression
    const fnBody = helperFns + ' return (' + jsExpr + ');';
    const result = Function(fnBody)();

    if (result === Infinity || result === -Infinity) {
      return { error: 'Division by zero' };
    }
    if (Number.isNaN(result)) {
      return { error: 'Math error' };
    }
    if (typeof result === 'number' && !Number.isFinite(result)) {
      return { error: 'Math overflow' };
    }
    // Format result: up to 12 significant digits
    let out;
    if (Math.abs(result) < 1e-12) out = '0';
    else out = Number.isFinite(result) ? (+result.toPrecision(12)).toString() : String(result);
    // trim trailing zeros
    if (out.indexOf('.') !== -1) out = out.replace(/\.0+$/,'').replace(/(\.\d*?[1-9])0+$/,'$1');
    return { value: out };
  } catch (err) {
    // Provide more specific message for division by zero detected at runtime
    if (err && /divide|Division|Infinity/i.test(String(err))) {
      return { error: 'Division by zero' };
    }
    return { error: 'Syntax error' };
  }
}

// History rendering
function renderHistory() {
  historyList.innerHTML = '';
  history.slice().reverse().forEach((it, idx) => {
    const li = document.createElement('li');
    li.tabIndex = 0;
    li.innerHTML = `<span class="history-expr">${escapeHtml(it.expr)}</span>
                    <strong class="history-res">${escapeHtml(it.res)}</strong>`;
    li.addEventListener('click', () => {
      expression = it.expr;
      updateDisplay();
    });
    li.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') li.click();
    });
    historyList.appendChild(li);
  });
  historyPanel.setAttribute('aria-hidden', history.length === 0 ? 'true' : 'false');
}

// escape HTML helper
function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// angle UI update
function updateAngleUI() {
  angleToggle.textContent = angleMode === 'deg' ? 'Deg' : 'Rad';
  angleToggle.title = angleMode === 'deg' ? 'Currently degrees — click to switch to radians' : 'Currently radians — click to switch to degrees';
}

// button handling
function handleButton(value, action) {
  if (action === 'clear') {
    expression = '';
    updateDisplay();
    return;
  }
  if (action === 'back') {
    expression = expression.slice(0, -1);
    updateDisplay();
    return;
  }
  if (action === 'equals') {
    const res = safeEvaluate(expression);
    if (res.error) {
      showError(res.error);
      return;
    }
    // push to history
    history.push({ expr: expression, res: res.value, time: Date.now() });
    if (history.length > 200) history.shift();
    saveState();
    renderHistory();
    display.textContent = res.value;
    expression = res.value; // allow chaining
    return;
  }
  if (action === 'percent') {
    expression += '%';
    updateDisplay();
    return;
  }

  // Memory actions
  if (action === 'mc') {
    memory = 0;
    localStorage.setItem('calc_memory', String(memory));
    subDisplay.textContent = 'Memory cleared';
    setTimeout(()=>subDisplay.textContent = '', 1000);
    return;
  }
  if (action === 'mr') {
    expression += String(memory);
    updateDisplay();
    return;
  }
  if (action === 'mplus') {
    const res = safeEvaluate(expression || '0');
    if (res.error) {
      showError(res.error);
      return;
    }
    memory = Number(res.value) + memory;
    localStorage.setItem('calc_memory', String(memory));
    subDisplay.textContent = 'M = ' + memory;
    setTimeout(()=>subDisplay.textContent = '', 1200);
    return;
  }
  if (action === 'mminus') {
    const res = safeEvaluate(expression || '0');
    if (res.error) {
      showError(res.error);
      return;
    }
    memory = memory - Number(res.value);
    localStorage.setItem('calc_memory', String(memory));
    subDisplay.textContent = 'M = ' + memory;
    setTimeout(()=>subDisplay.textContent = '', 1200);
    return;
  }

  // append typed value
  if (value) {
    // keep expression reasonably short
    if (expression.length > 240) return;
    expression += value;
    updateDisplay();
  }
}

// click events
keys.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const value = btn.getAttribute('data-value');
  const action = btn.getAttribute('data-action');
  if (value) handleButton(value, null);
  else handleButton(null, action);
});

// other controls
historyToggle.addEventListener('click', () => {
  const hidden = historyPanel.getAttribute('aria-hidden') === 'true';
  historyPanel.setAttribute('aria-hidden', String(!hidden));
});
clearHistoryBtn.addEventListener('click', () => {
  history = [];
  saveState();
  renderHistory();
});

// theme toggle
themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  if (next === 'light') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('calc_theme', next);
});

// angle toggle
angleToggle.addEventListener('click', () => {
  angleMode = angleMode === 'deg' ? 'rad' : 'deg';
  updateAngleUI();
  localStorage.setItem('calc_angle', angleMode);
});

// keyboard support
window.addEventListener('keydown', (e) => {
  const key = e.key;
  // allow digits
  if ((/^[0-9]$/).test(key)) {
    handleButton(key, null); e.preventDefault(); return;
  }
  if (key === 'Enter' || key === '=') { handleButton(null,'equals'); e.preventDefault(); return; }
  if (key === 'Backspace') { handleButton(null,'back'); e.preventDefault(); return; }
  if (key === 'Escape') { handleButton(null,'clear'); e.preventDefault(); return; }
  if (key === '.') { handleButton('.', null); e.preventDefault(); return; }
  if (key === '+' || key === '-' || key === '*' || key === '/') {
    const map = {'*':'×','/':'÷'};
    handleButton(map[key] || key, null); e.preventDefault(); return;
  }
  if (key === '^') { handleButton('^', null); e.preventDefault(); return; }
  if (key === '(' || key === ')') { handleButton(key, null); e.preventDefault(); return; }
  if (key === '!') { handleButton('!', null); e.preventDefault(); return; }
  // quick function shortcuts (lowercase)
  if (key.toLowerCase() === 's') { handleButton('sin(', null); e.preventDefault(); return; }
  if (key.toLowerCase() === 'c') { handleButton('cos(', null); e.preventDefault(); return; }
  if (key.toLowerCase() === 't') { handleButton('tan(', null); e.preventDefault(); return; }
  if (key.toLowerCase() === 'g') { handleButton('gamma(', null); e.preventDefault(); return; }
});

// persist on unload
window.addEventListener('beforeunload', saveState);

// initial render
updateDisplay();
renderHistory();