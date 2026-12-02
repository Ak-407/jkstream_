const question = document.querySelector('#question');
const history = [];
const messages = document.querySelector('#messages');
async function submitForm(form, url, options, output, display) {
  const button = form.querySelector('button');
  button.disabled = true;
  output.textContent = 'Working…';
  try {
    const response = await fetch(url, {method: 'POST', ...options});
    const data = await response.json();
    output.textContent = response.ok ? display(data) : data.error || data.response || 'Please try again.';
  } catch {
    output.textContent = 'The request could not be completed. Please try again.';
  } finally {
    button.disabled = false;
  }
}
document.querySelector('#chat-form').onsubmit = async event => {
  event.preventDefault();
  const text = question.value.trim();
  if (!text) return;
  const heading = document.createElement('strong');
  heading.textContent = text;
  const reply = document.createElement('p');
  reply.className = 'transcript';
  messages.append(heading, reply);
  question.value = '';
  await submitForm(event.currentTarget, '/chatmodel', {
    headers: {'Content-Type': 'application/json'}, body: JSON.stringify({message: text, history: history.slice(-6)})
  }, reply, data => {
    history.push({role: 'user', content: text}, {role: 'assistant', content: data.response});
    history.splice(0, Math.max(0, history.length - 6));
    return data.response;
  });
};
document.querySelector('#ocr-form').onsubmit = event => {
  event.preventDefault();
  submitForm(event.currentTarget, '/ocr', {body: new FormData(event.currentTarget)},
    document.querySelector('#extracted'), data => [data.text, data.summary].filter(Boolean).join('\n\n'));
};
const Voice = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Voice) {
  const voice = document.querySelector('#voice');
  voice.hidden = false;
  const recognition = new Voice();
  voice.onclick = () => recognition.start();
  recognition.onstart = () => { voice.disabled = true; };
  recognition.onend = () => { voice.disabled = false; };
  recognition.onerror = () => { messages.append('Voice input is unavailable. You can type your question.'); };
  recognition.onresult = event => { question.value = event.results[0][0].transcript; };
}
