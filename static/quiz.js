const quiz = document.getElementById('quiz');
const questions = [...quiz.querySelectorAll('fieldset')];
const back = document.getElementById('quiz-back');
const next = document.getElementById('quiz-next');
const submit = document.getElementById('quiz-submit');
let page = 0;
function showPage(index, moveFocus = true) {
  page = index;
  document.getElementById('progress').value = page + 1;
  questions.forEach((q,i) => { q.hidden = page !== i; });
  back.hidden = page === 0;
  next.hidden = page === questions.length - 1;
  submit.hidden = !next.hidden;
  if (moveFocus) questions[page].querySelector('legend').focus();
}
back.onclick = () => showPage(page - 1);
next.onclick = () => {
  if (questions[page].querySelector('input').reportValidity()) showPage(page + 1);
};
quiz.addEventListener('invalid', event => {
  const index = questions.indexOf(event.target.closest('fieldset'));
  if (index >= 0 && index !== page) showPage(index);
}, true);
showPage(0, false);
