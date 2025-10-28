const STORAGE_KEY = 'user_profile';

function loadFromLocalStorage() {
  const data = localStorage.getItem(STORAGE_KEY);
  return data ? JSON.parse(data) : null;
}

function saveToLocalStorage(userData) {
  if (userData) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(userData));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

function loadFromIPC() {
  if (!window.electronAPI || typeof window.electronAPI.getUserProfile !== 'function') {
    return null;
  }
  try {
    return window.electronAPI.getUserProfile();
  } catch (err) {
    console.warn('IPC getUserProfile failed:', err.message);
    return null;
  }
}

function saveToIPC(userData) {
  if (!window.electronAPI || typeof window.electronAPI.saveUserProfile !== 'function') {
    return false;
  }
  try {
    window.electronAPI.saveUserProfile(userData);
    return true;
  } catch (err) {
    console.warn('IPC saveUserProfile failed:', err.message);
    return false;
  }
}

function deleteViaIPC() {
  if (!window.electronAPI || typeof window.electronAPI.deleteUserProfile !== 'function') {
    return false;
  }
  try {
    window.electronAPI.deleteUserProfile();
    return true;
  } catch (err) {
    console.warn('IPC deleteUserProfile failed:', err.message);
    return false;
  }
}

const UserManager = {
  STORAGE_KEY,

  getUser() {
    const ipcUser = loadFromIPC();
    if (ipcUser) {
      saveToLocalStorage(ipcUser);
      return ipcUser;
    }
    return loadFromLocalStorage();
  },

  saveUser(userData) {
    saveToLocalStorage(userData);
    saveToIPC(userData);
  },

  hasUser() {
    return this.getUser() !== null;
  },

  // createUser optionally accepts a 7th argument passwordHash (string)
  createUser(name, scheduleType, startDate, workStartTime, workEndTime, customPattern = null, passwordHash) {
    const user = {
      name,
      scheduleType,
      startDate,
      workStartTime,
      workEndTime,
      customPattern,
      // store password hash if provided (may be undefined for no-password flows)
      passwordHash: typeof passwordHash === 'string' ? passwordHash : undefined,
      createdAt: new Date().toISOString()
    };
    this.saveUser(user);
    return user;
  },

  updateUser(updates) {
    const current = this.getUser();
    if (!current) return null;
    const updated = { ...current, ...updates };
    this.saveUser(updated);
    return updated;
  },

  deleteUser() {
    saveToLocalStorage(null);
    deleteViaIPC();
  },

  // helper: hash a password using Web Crypto (SHA-256) and return hex
  async hashPassword(password) {
    if (!password || typeof password !== 'string') return '';
    if (typeof window === 'undefined' || !window.crypto || !window.crypto.subtle) {
      // fallback simple hash (not cryptographically strong) — prefer electron with WebCrypto
      let hash = 0;
      for (let i = 0; i < password.length; i++) {
        hash = ((hash << 5) - hash) + password.charCodeAt(i);
        hash |= 0;
      }
      return String(hash);
    }
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    const arr = Array.from(new Uint8Array(digest));
    return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
};

const WorkScheduleCalculator = {
  isWorkDay(date, user) {
    if (!user) return false;

    const startDate = new Date(user.startDate);
    startDate.setHours(0, 0, 0, 0);
    const checkDate = new Date(date);
    checkDate.setHours(0, 0, 0, 0);

    // compute signed days difference (can be negative if checkDate < startDate)
    const daysDiff = Math.floor((checkDate - startDate) / (1000 * 60 * 60 * 24));

    // Helper to normalize modulo for negative numbers
    const mod = (n, m) => ((n % m) + m) % m;

    switch (user.scheduleType) {
      case '12x36': {
      
        const dayOfMonth = checkDate.getDate();

    
        if (user.customPattern === 'odd' || user.customPattern === 'even') {
      
          const prevMonthLastDay = new Date(checkDate.getFullYear(), checkDate.getMonth(), 0).getDate();
          const invert = prevMonthLastDay === 31;

          let effective = user.customPattern; 
          if (invert) {
            effective = effective === 'odd' ? 'even' : 'odd';
          }

          if (effective === 'odd') return dayOfMonth % 2 === 1;
          return dayOfMonth % 2 === 0;
        }
        const pos = mod(daysDiff, 2);
        return pos === 0;
      }

      case '5x2': {
        const dayOfWeek = checkDate.getDay();
        return dayOfWeek >= 1 && dayOfWeek <= 5;
      }

      case '6x1': {
        const dayOfWeek = checkDate.getDay();
        if (user.customPattern && typeof user.customPattern === 'number') {
          return dayOfWeek !== user.customPattern;
        }
        const pos = mod(daysDiff, 7);
        return pos !== 6;
      }

      case '4x3': {
        const pos = mod(daysDiff, 7);
        return pos < 4;
      }

      case 'custom': {
        if (!user.customPattern || !Array.isArray(user.customPattern) || user.customPattern.length === 0) return false;
        const cycleLength = user.customPattern.length;
        const positionInCycle = mod(daysDiff, cycleLength);
        return user.customPattern[positionInCycle] === 1;
      }

      case 'fixed': {
        if (!user.customPattern || !Array.isArray(user.customPattern) || user.customPattern.length === 0) return false;
        const dayOfWeek = checkDate.getDay();
        return user.customPattern.includes(dayOfWeek);
      }

      default:
        return false;
    }
  },

  getScheduleDescription(scheduleType) {
    const descriptions = {
      '12x36': '12 horas de trabalho, 36 horas de folga (dias alternados)',
      '5x2': '5 dias de trabalho, 2 dias de folga (segunda a sexta)',
      '6x1': '6 dias de trabalho, 1 dia de folga',
      '4x3': '4 dias de trabalho, 3 dias de folga',
      'custom': 'Padrão personalizado de dias',
      'fixed': 'Dias fixos da semana'
    };
    return descriptions[scheduleType] || 'Desconhecido';
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { UserManager, WorkScheduleCalculator };
}
