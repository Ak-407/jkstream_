(() => {
  const chat = document.querySelector('[data-chat]');
  if (!chat) return;
  const isWidget = chat instanceof HTMLDialogElement;
  const input = chat.querySelector('[data-chat-input]');
  const form = chat.querySelector('[data-chat-form]');
  const send = chat.querySelector('[data-send]');
  const messages = chat.querySelector('[data-messages]');
  const history = [];
  let waiting = false;

  function writeText(element, value) {
    element.textContent = '';
    // Build links from plain text. Provider messages and uploaded text never become HTML.
    for (const piece of value.split(/(https?:\/\/[^\s<>]+)/g)) {
      if (/^https?:\/\//.test(piece)) {
        const link = document.createElement('a');
        link.href = piece;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = piece;
        element.append(link);
      } else {
        element.append(document.createTextNode(piece));
      }
    }
  }

  function appendMessage(text, role) {
    const row = document.createElement('div');
    row.className = 'message ' + role + '-message';
    const body = document.createElement('div');
    body.className = 'bubble';
    writeText(body, text);
    row.append(body);
    messages.append(row);
    messages.scrollTop = messages.scrollHeight;
    return body;
  }

  function showBoards(reply, boards) {
    reply.replaceChildren();
    reply.classList.add('notice-list');
    for (const board of boards) {
      const heading = document.createElement('strong');
      heading.textContent = board.name + ' notices';
      const source = document.createElement('small');
      const publisher = board.items[0]?.source;
      source.textContent = !publisher ? 'No notices available right now.' :
        (board.cached ? 'Saved copy · ' : '') + (publisher === board.name ? 'Official board' : 'Reported by ' + publisher);
      reply.append(heading,source);
      for (const item of board.items) {
        if (!item.link.startsWith('https://')) continue;
        const notice = document.createElement('a');
        notice.target = '_blank';
        notice.rel = 'noopener noreferrer';
        notice.href = item.link;
        notice.textContent = item.title;
        if (item.date) {
          const date = document.createElement('small');
          date.textContent = item.date;
          notice.prepend(date);
        }
        reply.append(notice);
      }
      const official = document.createElement('a');
      official.href = board.official;
      official.target = '_blank';
      official.rel = 'noopener noreferrer';
      official.className = 'official-board';
      official.textContent = 'Visit official ' + board.name + ' site ↗';
      reply.append(official);
    }
  }

  async function ask(text) {
    if (!text || waiting) return;
    waiting = true;
    send.disabled = true;
    chat.querySelectorAll('.chat-intro, .chat-prompts').forEach(part => { part.hidden = true; });
    appendMessage(text, 'user');
    const reply = appendMessage('Thinking…', 'bot');
    try {
      const response = await fetch(chat.dataset.chat, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({message: text, history})
      });
      const data = await response.json();
      if (!response.ok || !data.response) throw new Error(data.error || 'StreamChat could not answer.');
      if (data.boards) showBoards(reply,data.boards);
      else writeText(reply, data.response);
      history.push({role:'user',content:text},{role:'assistant',content:data.response});
      history.splice(0, Math.max(0, history.length - 6));
    } catch (error) {
      reply.textContent = error instanceof TypeError || error instanceof SyntaxError
        ? 'Connection interrupted. Please try again.' : error.message;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-light btn-sm ms-2';
      retry.textContent = 'Retry';
      retry.onclick = () => { if (!waiting) { retry.remove(); ask(text); } };
      reply.append(retry);
    } finally {
      waiting = false;
      send.disabled = false;
      if (reply.classList.contains('notice-list')) {
        messages.scrollTop += reply.getBoundingClientRect().top - messages.getBoundingClientRect().top - 12;
      } else messages.scrollTop = messages.scrollHeight;
    }
  }

  form.onsubmit = event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || waiting) return;
    input.value = '';
    ask(text);
  };
  chat.querySelectorAll('[data-prompt]').forEach(button => { button.onclick = () => ask(button.textContent); });
  if (isWidget) {
    const launch = document.getElementById('chat-launch');
    launch.onclick = () => {
      chat.showModal();
      launch.setAttribute('aria-expanded', 'true');
      if (matchMedia('(min-width: 769px)').matches) input.focus();
    };
    chat.querySelector('.chat-close-btn').onclick = () => chat.close();
    chat.onclose = () => { launch.setAttribute('aria-expanded','false'); launch.focus(); };
    return;
  }

  if (location.hash === '#resume') {
    input.focus();
    input.value = 'How can I improve my resume?';
  }
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  };

  const theme = document.getElementById('chat-theme');
  function applyTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    theme.setAttribute('aria-pressed', String(dark));
  }
  try { applyTheme(localStorage.getItem('jk-chat-theme') === 'dark'); } catch { applyTheme(false); }
  theme.onclick = () => {
    const dark = theme.getAttribute('aria-pressed') !== 'true';
    applyTheme(dark);
    try { localStorage.setItem('jk-chat-theme',dark ? 'dark' : 'light'); } catch { /* Private browsing. */ }
  };
  const voice = document.getElementById('voice-btn');
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (Recognition) {
    voice.hidden = false;
    const recognition = new Recognition();
    voice.onclick = () => {
      try { recognition.start(); } catch { input.focus(); }
    };
    recognition.onstart = () => { voice.disabled = true; };
    recognition.onend = () => { voice.disabled = false; };
    recognition.onresult = event => { input.value = event.results[0][0].transcript; input.focus(); };
    recognition.onerror = () => appendMessage('Voice input is unavailable. You can type your question.', 'bot');
  }

  const picker = document.getElementById('file-input');
  const dropZone = document.getElementById('file-upload');
  async function upload(file) {
    if (!file || picker.disabled) return;
    const status = document.getElementById('file-status');
    picker.disabled = true;
    chat.querySelectorAll('.chat-intro, .chat-prompts').forEach(part => { part.hidden = true; });
    status.textContent = 'Reading notice…';
    const body = new FormData();
    body.append('file',file);
    try {
      const response = await fetch('/ocrchatmodel',{method:'POST',body});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not read the notice.');
      appendMessage(data.text,'bot');
      if (data.summary) appendMessage(data.summary,'bot');
      else {
        const summarize = document.createElement('button');
        summarize.type = 'button';
        summarize.className = 'btn btn-outline-secondary btn-sm';
        summarize.textContent = 'Ask AI to summarize this text';
        summarize.onclick = () => ask('Summarize this notice and highlight dates and eligibility:\n\n' + data.text.slice(0,9800));
        messages.append(summarize);
      }
      status.textContent = file.name;
      messages.scrollTop = messages.scrollHeight;
    } catch (error) {
      status.textContent = error instanceof TypeError || error instanceof SyntaxError ? 'Upload failed. Try again.' : error.message;
    } finally {
      picker.disabled = false;
      picker.value = '';
    }
  }
  picker.onchange = () => upload(picker.files[0]);
  dropZone.ondragover = event => event.preventDefault();
  dropZone.ondrop = event => { event.preventDefault(); upload(event.dataTransfer.files[0]); };
})();
