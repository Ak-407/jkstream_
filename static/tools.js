const testSearch = document.getElementById('test-search');
if (testSearch) {
  const choices = [...document.querySelectorAll('.test-grid li')];
  testSearch.addEventListener('input', () => {
    const term = testSearch.value.trim().toLowerCase();
    let count = 0;
    choices.forEach(choice => {
      choice.hidden = !choice.querySelector('h3').textContent.toLowerCase().includes(term);
      if (!choice.hidden) count++;
    });
    document.getElementById('test-count').textContent = count;
    document.getElementById('no-tests').hidden = count > 0;
  });
}
const resume = document.getElementById('resume');
if (resume) {
  resume.onchange = () => {
    const file = resume.files[0];
    document.getElementById('file-title').textContent = file?.name || 'Drop your resume here';
    document.getElementById('file-info').textContent = file ? Math.ceil(file.size/1024) + ' KB' : 'PDF, DOCX or TXT with selectable text';
    resume.parentElement.querySelector('.choose-file').textContent = file ? 'Replace file' : 'Choose file';
    resume.parentElement.classList.toggle('has-file', !!file);
  };
  document.getElementById('analysis')?.focus();
  resume.form.addEventListener('submit', () => {
    const btn = resume.form.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Analysing your resume…';
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      const btn = resume.form.querySelector('button');
      btn.disabled = false;
      btn.textContent = 'Analyse resume';
    }
  });
}
