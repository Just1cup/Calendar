document.addEventListener('DOMContentLoaded', () => {
  const storedUser = UserManager.getUser();
  const steps = Array.from(document.querySelectorAll('.onboarding-step'));
  const progressSteps = Array.from(document.querySelectorAll('.progress-step'));

  const loginStep = document.getElementById('login-step');
  const loginUsername = document.getElementById('login-username');
  const loginPassword = document.getElementById('login-password');
  const loginBtn = document.getElementById('login-btn');
  const createAccountBtn = document.getElementById('create-account-btn');

  const stepForm = {
    1: {
      next: document.getElementById('next-step-1'),
      inputs: {
        name: document.getElementById('user-name')
      }
    },
    2: {
      next: document.getElementById('next-step-2'),
      back: document.getElementById('back-step-2'),
      radios: Array.from(document.querySelectorAll('input[name="schedule-type"]'))
    },
    3: {
      finish: document.getElementById('finish-onboarding'),
      back: document.getElementById('back-step-3'),
      inputs: {
        startDate: document.getElementById('start-date'),
        workStart: document.getElementById('work-start-time'),
        workEnd: document.getElementById('work-end-time')
      },
      fixedDaysSection: document.getElementById('fixed-days-config'),
      customSection: document.getElementById('custom-pattern-config'),
      fixedCheckboxes: Array.from(document.querySelectorAll('#fixed-days-config input[type="checkbox"]')),
      patternLength: document.getElementById('pattern-length'),
      generatePatternBtn: document.getElementById('generate-pattern'),
      patternEditor: document.getElementById('pattern-editor')
    }
  };

  const onboardingState = {
    currentStep: 1,
    name: '',
    scheduleType: '12x36',
    startDate: '',
    workStartTime: '08:00',
    workEndTime: '17:00',
    customPattern: null,
    passwordHash: undefined
  };

  const todayISO = new Date().toISOString().split('T')[0];
  stepForm[3].inputs.startDate.value = todayISO;
  stepForm[3].inputs.workStart.value = onboardingState.workStartTime;
  stepForm[3].inputs.workEnd.value = onboardingState.workEndTime;

  function setStep(step) {
    onboardingState.currentStep = step;
    steps.forEach((element, index) => {
      // show only the active step (Tailwind .hidden used in markup)
      element.classList.toggle('hidden', index !== step - 1);
    });
    progressSteps.forEach((element, index) => {
      // progress dot: highlighted when index < step
      if (index < step) {
        element.classList.remove('bg-gray-300');
        element.classList.add('bg-indigo-600');
      } else {
        element.classList.remove('bg-indigo-600');
        element.classList.add('bg-gray-300');
      }
    });
  }

  function updateStepThreeSections() {
    const type = onboardingState.scheduleType;
    const { fixedDaysSection, customSection } = stepForm[3];
    fixedDaysSection.classList.toggle('hidden', type !== 'fixed');
    customSection.classList.toggle('hidden', type !== 'custom');
  }

  function generatePattern(length) {
    const editor = stepForm[3].patternEditor;
    editor.innerHTML = '';
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < length; i += 1) {
      const item = document.createElement('div');
      item.className = 'pattern-day work';
      item.dataset.index = String(i);
      item.dataset.value = '1';

      const label = document.createElement('div');
      label.className = 'pattern-day-label';
      label.textContent = `Dia ${i + 1}`;

      const status = document.createElement('div');
      status.className = 'pattern-day-status';
      status.textContent = 'Trabalho';

      item.appendChild(label);
      item.appendChild(status);
      item.addEventListener('click', () => {
        const isWorkDay = item.dataset.value === '1';
        if (isWorkDay) {
          item.dataset.value = '0';
          item.classList.replace('work', 'off');
          status.textContent = 'Folga';
        } else {
          item.dataset.value = '1';
          item.classList.replace('off', 'work');
          status.textContent = 'Trabalho';
        }
      });

      fragment.appendChild(item);
    }
    editor.appendChild(fragment);
  }

  // If a user is already stored, show the login step first
  if (storedUser) {
    // show login, hide onboarding steps
    if (loginStep) loginStep.classList.remove('hidden');
    steps.forEach((el) => el.classList.add('hidden'));
  } else {
    // no stored user — hide login and start onboarding
    if (loginStep) loginStep.classList.add('hidden');
    setStep(1);
  }

  // Login handlers
  if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
      const name = (loginUsername && loginUsername.value || '').trim();
      const pass = (loginPassword && loginPassword.value) || '';
      if (!name || !pass) {
        alert('Informe usuário e senha.');
        return;
      }
      if (!storedUser) {
        alert('Nenhum usuário registrado. Clique em "Criar conta" para registrar.');
        return;
      }
      if (name !== storedUser.name) {
        alert('Usuário inválido.');
        return;
      }
      const hash = await UserManager.hashPassword(pass);
      if (!hash) {
        alert('Erro ao processar a senha.');
        return;
      }
      if (storedUser.passwordHash && storedUser.passwordHash === hash) {
        // successful login
        window.location.replace('index.html');
      } else {
        alert('Usuário ou senha incorretos.');
      }
    });
  }

  if (createAccountBtn) {
    createAccountBtn.addEventListener('click', async () => {
      // treat current login fields as initial name/password for the creation flow
      const name = (loginUsername && loginUsername.value || '').trim();
      const pass = (loginPassword && loginPassword.value) || '';
      if (!name) {
        alert('Informe um nome de usuário para criar a conta.');
        return;
      }
      // compute password hash (may be empty string allowed)
      const hash = pass ? await UserManager.hashPassword(pass) : undefined;
      onboardingState.name = name;
      onboardingState.passwordHash = hash;
      // hide login and start onboarding
      if (loginStep) loginStep.classList.add('hidden');
      stepForm[1].inputs.name.value = name;
      setStep(1);
    });
  }

  stepForm[1].next.addEventListener('click', () => {
    const nameValue = stepForm[1].inputs.name.value.trim();
    if (!nameValue) {
      alert('Por favor, informe seu nome.');
      return;
    }
    onboardingState.name = nameValue;
    setStep(2);
  });

  stepForm[2].next.addEventListener('click', () => {
    const selected = stepForm[2].radios.find((radio) => radio.checked);
    onboardingState.scheduleType = selected ? selected.value : '12x36';
    updateStepThreeSections();
    setStep(3);
  });

  stepForm[2].back.addEventListener('click', () => setStep(1));
  stepForm[3].back.addEventListener('click', () => setStep(2));

  stepForm[3].generatePatternBtn.addEventListener('click', () => {
    const lengthValue = parseInt(stepForm[3].patternLength.value, 10) || 7;
    const constrained = Math.max(2, Math.min(30, lengthValue));
    stepForm[3].patternLength.value = constrained;
    generatePattern(constrained);
  });

  stepForm[2].radios.forEach((radio) => {
    radio.addEventListener('change', () => {
      onboardingState.scheduleType = radio.value;
      updateStepThreeSections();
    });
  });

  stepForm[3].finish.addEventListener('click', () => {
    const { inputs, fixedCheckboxes, patternEditor } = stepForm[3];
    if (!inputs.startDate.value) {
      alert('Selecione a data de início.');
      return;
    }

    onboardingState.startDate = inputs.startDate.value;
    onboardingState.workStartTime = inputs.workStart.value || '08:00';
    onboardingState.workEndTime = inputs.workEnd.value || '17:00';

    if (onboardingState.scheduleType === 'fixed') {
      const selectedDays = fixedCheckboxes
        .filter((checkbox) => checkbox.checked)
        .map((checkbox) => parseInt(checkbox.value, 10));
      if (selectedDays.length === 0) {
        alert('Escolha ao menos um dia da semana.');
        return;
      }
      onboardingState.customPattern = selectedDays;
    } else if (onboardingState.scheduleType === 'custom') {
      const patternDays = Array.from(patternEditor.querySelectorAll('.pattern-day'));
      if (patternDays.length === 0) {
        alert('Gere o padrão personalizado.');
        return;
      }
      onboardingState.customPattern = patternDays.map((day) => parseInt(day.dataset.value, 10));
    } else {
      onboardingState.customPattern = null;
    }

    UserManager.createUser(
      onboardingState.name,
      onboardingState.scheduleType,
      onboardingState.startDate,
      onboardingState.workStartTime,
      onboardingState.workEndTime,
      onboardingState.customPattern,
      onboardingState.passwordHash
    );

    window.location.replace('index.html');
  });

  if (!storedUser) setStep(1);
  updateStepThreeSections();
  generatePattern(parseInt(stepForm[3].patternLength.value, 10) || 7);
});
