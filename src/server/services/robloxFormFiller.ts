import type { Page } from 'playwright';
import type { FirefoxMarionetteSession } from './firefoxMarionetteDriver.js';

export interface RobloxSignupFormPayload {
  birthMonth: string; // 'Jan'..'Dec'
  birthDay: string; // '01'..'28'
  birthYear: string; // '1990'..'2010'
  username: string;
  gender: 'MALE' | 'FEMALE';
  password: string;
  pxAlreadyWaited?: boolean;
}

export interface RobloxAutofillResult {
  ok: boolean;
  step1Filled: boolean;
  continueClicked: boolean;
  passwordFilled: boolean;
  submitClicked: boolean;
  finalUsername?: string;
}

/**
 * Skrip JS murni (ES2020) hasil inspeksi langsung DOM https://www.roblox.com/CreateAccount.
 * Mendukung dua variasi UI Roblox:
 *  - V2 (Radix Combobox + Continue -> #signup-v2-password + button[aria-label="Add password"])
 *  - V1 (select#MonthDropdown/#DayDropdown/#YearDropdown + #signup-username + #MaleButton/#FemaleButton + #signup-password + #signup-button)
 *
 * Mengisi formulir dan mengklik tombol Sign Up (`Add password` / `#signup-button`) secara otomatis
 * agar pengguna hanya mengerjakan tantangan CAPTCHA. Tidak menyentuh/mengakali CAPTCHA.
 */
export const ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN = `function(data) {
  return new Promise(function(resolve) {
    try {
      var randDelay = function(minMs, maxMs) {
        return minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
      };
      var pointerState = {
        x: randDelay(140, 420),
        y: randDelay(100, 320),
      };
      var getRandomTargetPoint = function(el) {
        try {
          if (el && typeof el.getBoundingClientRect === 'function') {
            var r = el.getBoundingClientRect();
            if (r && r.width > 2 && r.height > 2) {
              var rx = r.left + r.width * (0.22 + Math.random() * 0.56);
              var ry = r.top + r.height * (0.25 + Math.random() * 0.5);
              return { x: Math.round(rx), y: Math.round(ry), hasRect: true };
            }
          }
        } catch (_e) {}
        return { x: pointerState.x, y: pointerState.y, hasRect: false };
      };
      var dispatchMouseSafe = function(target, type, x, y, buttons) {
        if (!target || typeof target.dispatchEvent !== 'function') return;
        try {
          if (type.indexOf('pointer') === 0 && typeof PointerEvent === 'function') {
            target.dispatchEvent(new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX: x,
              clientY: y,
              pointerId: 1,
              pointerType: 'mouse',
              isPrimary: true,
              buttons: buttons || 0,
            }));
            return;
          }
        } catch (_e) {}
        try {
          if (typeof MouseEvent === 'function') {
            target.dispatchEvent(new MouseEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX: x,
              clientY: y,
              buttons: buttons || 0,
            }));
          }
        } catch (_e) {}
      };
      var glidePointerTo = function(el, cb) {
        var pt = getRandomTargetPoint(el);
        if (!pt.hasRect) {
          setTimeout(function() { if (cb) cb(pt); }, randDelay(30, 75));
          return;
        }
        var sx = pointerState.x;
        var sy = pointerState.y;
        var cx = (sx + pt.x) / 2 + randDelay(-28, 28);
        var cy = (sy + pt.y) / 2 + randDelay(-22, 22);
        var steps = randDelay(3, 5);
        var stepIdx = 0;
        var moveNext = function() {
          stepIdx++;
          var t = stepIdx / steps;
          var mt = 1 - t;
          var nx = Math.round(mt * mt * sx + 2 * mt * t * cx + t * t * pt.x);
          var ny = Math.round(mt * mt * sy + 2 * mt * t * cy + t * t * pt.y);
          pointerState.x = nx;
          pointerState.y = ny;
          dispatchMouseSafe(document, 'pointermove', nx, ny, 0);
          dispatchMouseSafe(document, 'mousemove', nx, ny, 0);
          if (stepIdx < steps) {
            setTimeout(moveNext, randDelay(22, 48));
          } else {
            dispatchMouseSafe(el, 'pointerover', pt.x, pt.y, 0);
            dispatchMouseSafe(el, 'mouseover', pt.x, pt.y, 0);
            dispatchMouseSafe(el, 'pointerenter', pt.x, pt.y, 0);
            dispatchMouseSafe(el, 'mouseenter', pt.x, pt.y, 0);
            setTimeout(function() { if (cb) cb(pt); }, randDelay(25, 65));
          }
        };
        moveNext();
      };
      var readFastText = function(el) {
        if (!el) return '';
        if (typeof el.textContent === 'string') return el.textContent;
        return typeof el.innerText === 'string' ? el.innerText : '';
      };
      var setSelect = function(sel, val) {
        if (!sel) return false;
        try { if (typeof sel.focus === 'function') sel.focus(); } catch (_e) {}
        var desc = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value');
        if (desc && desc.set) desc.set.call(sel, val);
        else sel.value = val;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        try { if (typeof sel.blur === 'function') sel.blur(); } catch (_e) {}
        return sel.value === val;
      };
      var setInput = function(el, val) {
        if (!el) return false;
        try { if (typeof el.focus === 'function') el.focus(); } catch (_e) {}
        var tracker = el._valueTracker;
        if (tracker && typeof tracker.setValue === 'function') {
          tracker.setValue(el.value === val ? '' : el.value);
        }
        var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
        if (desc && desc.set) desc.set.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        try {
          var lastChar = val && val.length > 0 ? val.slice(-1) : 'Backspace';
          el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: lastChar }));
        } catch (_e) {}
        return el.value === val;
      };
      var typeHumanInput = function(el, val, cb) {
        var reselectFn = arguments.length > 3 ? arguments[3] : null;
        if (!el && typeof reselectFn === 'function') el = reselectFn();
        if (!el) {
          if (cb) cb(false);
          return;
        }
        var getLiveEl = function() {
          if (el && el.isConnected !== false) return el;
          if (typeof reselectFn === 'function') {
            var fresh = reselectFn();
            if (fresh) {
              el = fresh;
              return el;
            }
          }
          return el;
        };
        var str = String(val || '');
        glidePointerTo(getLiveEl(), function(pt) {
          var live = getLiveEl();
          if (!live) {
            if (cb) cb(false);
            return;
          }
          dispatchMouseSafe(live, 'pointerdown', pt.x, pt.y, 1);
          dispatchMouseSafe(live, 'mousedown', pt.x, pt.y, 1);
          try { if (typeof live.focus === 'function') live.focus(); } catch (_e) {}
          dispatchMouseSafe(live, 'pointerup', pt.x, pt.y, 0);
          dispatchMouseSafe(live, 'mouseup', pt.x, pt.y, 0);
          var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
          var writeVal = function(targetEl, nextStr) {
            if (!targetEl) return;
            var tracker = targetEl._valueTracker;
            if (tracker && typeof tracker.setValue === 'function') {
              tracker.setValue(targetEl.value === nextStr ? '' : targetEl.value);
            }
            if (desc && desc.set) desc.set.call(targetEl, nextStr);
            else targetEl.value = nextStr;
          };
          // Kosongkan dulu bila sebelumnya ada nilai lain
          if (live.value) {
            writeVal(live, '');
            live.dispatchEvent(new Event('input', { bubbles: true }));
          }
          var idx = 0;
          var typeNext = function() {
            var cur = getLiveEl();
            if (!cur) {
              if (cb) cb(false);
              return;
            }
            if (idx >= str.length) {
              if (cur.value !== str) {
                writeVal(cur, str);
                cur.dispatchEvent(new Event('input', { bubbles: true }));
              }
              cur.dispatchEvent(new Event('change', { bubbles: true }));
              setTimeout(function() {
                var endEl = getLiveEl();
                try { if (endEl && typeof endEl.blur === 'function') endEl.blur(); } catch (_e) {}
                if (cb) cb(Boolean(endEl && endEl.value === str));
              }, randDelay(85, 175));
              return;
            }
            var ch = str[idx];
            idx++;
            try {
              cur.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: ch }));
            } catch (_e) {}
            writeVal(cur, str.slice(0, idx));
            cur.dispatchEvent(new Event('input', { bubbles: true }));
            try {
              cur.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ch }));
            } catch (_e) {}
            var baseGap = str.length > 13 ? randDelay(26, 62) : randDelay(32, 78);
            var pause = Math.random() < 0.12 ? baseGap + randDelay(45, 95) : baseGap;
            setTimeout(typeNext, pause);
          };
          setTimeout(typeNext, randDelay(45, 110));
        });
      };

      var resolveBirthdaySelects = function() {
        var selects = Array.from(document.querySelectorAll('select'));
        var findByOpt = function(val, exclude) {
          return selects.find(function(s) {
            if (exclude && exclude.indexOf(s) !== -1) return false;
            return Array.from(s.options).some(function(o) { return o.value === val; });
          });
        };
        var findSelFallback = function(found, selCss) {
          return found || document.querySelector(selCss);
        };
        var ySel = findSelFallback(
          findByOpt('2000') || findByOpt('2001'),
          'select#YearDropdown, #YearDropdown select'
        ) || selects.find(function(s) { return s.options.length >= 50; });
        var mSel = findSelFallback(
          findByOpt('Jan', [ySel]),
          'select#MonthDropdown, #MonthDropdown select'
        );
        var dSel = findSelFallback(
          findByOpt('28', [ySel, mSel]) || findByOpt('01', [ySel, mSel]),
          'select#DayDropdown, #DayDropdown select'
        ) || selects.find(function(s) {
          return s !== ySel && s !== mSel && s.options.length >= 28 && s.options.length <= 32;
        });
        if (!mSel) {
          mSel = selects.find(function(s) {
            return s !== ySel && s !== dSel && s.options.length >= 12 && s.options.length <= 13;
          });
        }
        return { mSel: mSel, dSel: dSel, ySel: ySel };
      };
      var monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      var selectMonthVal = function(sel, monthCode) {
        if (!sel) return false;
        if (setSelect(sel, monthCode)) return true;
        var mIdx = monthNames.indexOf(monthCode);
        if (mIdx >= 0) {
          var mNum = String(mIdx + 1);
          var mPad = (mIdx + 1 < 10 ? '0' : '') + mNum;
          if (setSelect(sel, mPad) || setSelect(sel, mNum)) return true;
          var opts = Array.from(sel.options || []);
          var offset = opts.length === 13 ? 1 : 0;
          var targetOpt = opts[mIdx + offset];
          if (targetOpt && targetOpt.value !== '') {
            return setSelect(sel, targetOpt.value);
          }
        }
        return false;
      };
      var selectDayVal = function(sel, dayCode) {
        if (!sel) return false;
        if (setSelect(sel, dayCode)) return true;
        var parsedDay = parseInt(dayCode, 10);
        if (!isNaN(parsedDay)) {
          var dNum = String(parsedDay);
          var dPad = (parsedDay < 10 ? '0' : '') + dNum;
          if (setSelect(sel, dPad) || setSelect(sel, dNum)) return true;
        }
        return false;
      };
      var applyBirthday = function() {
        var sels = resolveBirthdaySelects();
        var mOk = selectMonthVal(sels.mSel, data.birthMonth);
        var dOk = selectDayVal(sels.dSel, data.birthDay);
        var yOk = setSelect(sels.ySel, data.birthYear);
        return Boolean(mOk && dOk && yOk);
      };
      var applyBirthdayHuman = function(cb) {
        var sels = resolveBirthdaySelects();
        glidePointerTo(sels.mSel, function() {
          var mOk = selectMonthVal(sels.mSel, data.birthMonth);
          setTimeout(function() {
            glidePointerTo(sels.dSel, function() {
              var dOk = selectDayVal(sels.dSel, data.birthDay);
              setTimeout(function() {
                glidePointerTo(sels.ySel, function() {
                  var yOk = setSelect(sels.ySel, data.birthYear);
                  setTimeout(function() {
                    if (cb) cb(Boolean(mOk && dOk && yOk));
                  }, randDelay(210, 390));
                });
              }, randDelay(150, 310));
            });
          }, randDelay(150, 310));
        });
      };

      var findGenderBtn = function() {
        var targetGenderRe = data.gender === 'MALE'
          ? /^(Male|Pria|Laki-laki|Lelaki|ชาย|เพศชาย|Nam|男性|남성|Masculino|Homme|Männlich|Uomo|Мужской|Mężczyzna|Erkek|Man)$/i
          : /^(Female|Wanita|Perempuan|หญิง|เพศหญิง|Nữ|女性|여성|Feminino|Femenino|Femme|Weiblich|Donna|Женский|Kobieta|Kadın|Vrouw)$/i;
        var allGenderRe = /^(Male|Female|Pria|Wanita|Laki-laki|Lelaki|Perempuan|ชาย|เพศชาย|หญิง|เพศหญิง|Nam|Nữ|男性|女性|남성|여성|Masculino|Feminino|Femenino|Homme|Femme|Männlich|Weiblich|Uomo|Donna|Мужской|Женский|Mężczyzna|Kobieta|Erkek|Kadın|Man|Vrouw)$/i;
        var genderBtns = Array.from(document.querySelectorAll('button')).filter(function(b) {
          var t = (b.textContent || '').trim();
          var al = (b.getAttribute && b.getAttribute('aria-label') || '').trim();
          return allGenderRe.test(t) || allGenderRe.test(al);
        });
        var matchedGenderBtn = genderBtns.find(function(b) {
          var t = (b.textContent || '').trim();
          var al = (b.getAttribute && b.getAttribute('aria-label') || '').trim();
          return targetGenderRe.test(t) || targetGenderRe.test(al);
        });
        if (matchedGenderBtn) return matchedGenderBtn;
        return document.querySelector(data.gender === 'MALE' ? '#MaleButton' : '#FemaleButton');
      };
      var clickGenderHuman = function(cb) {
        var btn = findGenderBtn();
        if (!btn) {
          if (cb) cb(false);
          return;
        }
        glidePointerTo(btn, function(pt) {
          dispatchMouseSafe(btn, 'pointerdown', pt.x, pt.y, 1);
          dispatchMouseSafe(btn, 'mousedown', pt.x, pt.y, 1);
          try { if (typeof btn.focus === 'function') btn.focus(); } catch (_e) {}
          dispatchMouseSafe(btn, 'pointerup', pt.x, pt.y, 0);
          dispatchMouseSafe(btn, 'mouseup', pt.x, pt.y, 0);
          btn.click();
          setTimeout(function() { if (cb) cb(true); }, randDelay(180, 360));
        });
      };

      var findContinueBtn = function() {
        var direct = document.querySelector('button[aria-label="Continue"], button[aria-label="Continuar"], form[data-testid="signup-form-v2"] button[type="submit"]');
        if (direct) return direct;
        return Array.from(document.querySelectorAll('button')).find(function(b) {
          return /^(Continue|Next|Lanjutkan|Teruskan|ดำเนินการต่อ|ถัดไป|Tiếp tục|Continuar|Avançar|Prosseguir|Próximo|Continuer|Weiter|Continua|次へ|続行|계속|계속하기|继续|繼續|Продолжить|Kontynuuj|Devam|Devam Et|Doorgaan)$/i.test((b.textContent || '').trim());
        }) || null;
      };

      var isStep2Active = function() {
        var panel2 = document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]');
        if (panel2) {
          return !panel2.classList.contains('invisible') && panel2.getAttribute('aria-hidden') !== 'true';
        }
        var passEl = document.querySelector('#signup-v2-password, #signup-password, input[name="signupPassword"]');
        if (!passEl) return false;
        if (findContinueBtn()) return false;
        var cs = window.getComputedStyle(passEl);
        return cs.visibility !== 'hidden' && cs.display !== 'none';
      };

      var findAddPasswordBtn = function() {
        var direct = document.querySelector('button[aria-label="Add password"], button[aria-label="Adicionar senha"], button[aria-label="Adicionar uma senha"], form[data-testid="add-auth-method-page"] button[type="submit"], [data-testid="password-auth-method"] button[type="submit"]');
        if (direct) return direct;
        var panel2 = document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]') || document;
        return Array.from(panel2.querySelectorAll('button')).find(function(b) {
          return /^(Add password|Sign Up|Create Account|Tambahkan kata sandi|Tambah kata sandi|Daftar|เพิ่มรหัสผ่าน|ลงทะเบียน|สมัครสมาชิก|Thêm mật khẩu|Đăng ký|Adicionar senha|Adicionar uma senha|Definir senha|Cadastrar-se|Cadastre-se|Criar conta|Criar uma conta|Añadir contraseña|Agregar contraseña|Regístrate|Registrarse|Ajouter un mot de passe|S'inscrire|Passwort hinzufügen|Registrieren|Aggiungi password|Registrati|パスワードを追加|新規登録|비밀번호 추가|회원가입|添加密码|注册|註冊|Добавить пароль|Регистрация|Dodaj hasło|Zarejestruj się|Şifre ekle|Kaydol)$/i.test((b.textContent || '').trim());
        }) || null;
      };

      var findV1SignupBtn = function() {
        var direct = document.querySelector('#signup-button');
        if (direct) return direct;
        var textMatch = Array.from(document.querySelectorAll('button')).find(function(b) {
          return /^(Sign Up|Daftar|ลงทะเบียน|สมัครสมาชิก|Đăng ký|Cadastrar-se|Cadastre-se|Criar conta|Criar uma conta|Regístrate|Registrarse|S'inscrire|Registrieren|Registrati|新規登録|회원가입|注册|註冊|Регистрация|Zarejestruj się|Kaydol|Aanmelden)$/i.test((b.textContent || '').trim());
        });
        if (textMatch) return textMatch;
        return document.querySelector('button[type="submit"]');
      };

      var hasBirthdayPromptError = function() {
        var userEl = document.querySelector('#signup-username, input[name="signupUsername"]');
        var scope = document.querySelector('[data-testid="signup-v2-form-panel"]') || (userEl && userEl.closest && userEl.closest('form')) || (userEl && userEl.parentElement);
        var text = readFastText(scope);
        return /Birthday must be set first|Tanggal lahir harus diisi|ต้องตั้งค่าวันเกิด|กรุณาระบุวันเกิด|A data de nascimento|Fecha de nacimiento|La date de naissance|Geburtsdatum|Ngày sinh|生年月日|생년월일/i.test(text);
      };

      var hasUsernameError = function() {
        var userEl = document.querySelector('#signup-username, input[name="signupUsername"]');
        if (!userEl) return false;
        if (userEl.getAttribute('aria-invalid') === 'true') return true;
        var v1Err = document.querySelector('#signup-usernameInputValidation');
        if (v1Err && (v1Err.textContent || '').trim().length > 0) return true;
        var scope = document.querySelector('[data-testid="signup-v2-form-panel"]') || (userEl.closest && userEl.closest('form')) || userEl.parentElement;
        var scopeText = readFastText(scope);
        return /(?:This username is already in use|Username is already in use|Username not appropriate for Roblox|Username is not appropriate|Usernames can only|Username must be|Birthday must be set first|Nama pengguna ini sudah digunakan|ชื่อผู้ใช้นี้ถูกใช้ไปแล้ว|ชื่อผู้ใช้ไม่เหมาะสม|Este nome de usuário já está em uso|Nome de usuário já está em uso|não é apropriado para|nomes de usuário só podem|nome de usuário deve|A data de nascimento deve|Este nombre de usuario ya está en uso|Ce nom d'utilisateur est déjà utilisé|Dieser Benutzername wird bereits verwendet|Tên người dùng này đã được sử dụng|このユーザー名はすでに使用されています|이미 사용 중인 사용자 이름)/i.test(scopeText);
      };

      var mutateSafeUsername = function(curr, attemptNum) {
        var cons = 'bcdfghjklmnprstvwyz';
        var vows = 'aeiou';
        var pick = function(s) { return s[Math.floor(Math.random() * s.length)]; };
        var d1 = Math.floor(Math.random() * 9) + 1;
        var d2 = Math.floor(Math.random() * 10);
        // Pada mutasi ke-3+, buat akar kata baru sepenuhnya agar lolos bila prefix awal memicu filter inappropriate
        if (attemptNum >= 3) {
          var freshRoot =
            pick(cons).toUpperCase() + pick(vows) + pick(cons) + pick(vows) +
            pick(cons).toUpperCase() + pick(vows) + pick(cons) + pick(vows);
          var d3 = Math.floor(Math.random() * 9) + 1;
          var d4 = Math.floor(Math.random() * 10);
          return (freshRoot + String(d1) + String(d2) + String(d3) + String(d4)).slice(0, 20);
        }
        var tail = pick(cons).toUpperCase() + pick(vows) + String(d1) + String(d2);
        var base = String(curr || 'rbxuser').replace(/_+$/g, '');
        if (base.length <= 6) {
          return (base + tail).slice(0, 20);
        }
        var keepLen = Math.min(Math.max(3, base.length - 4), 16);
        return (base.slice(0, keepLen) + tail).slice(0, 20);
      };

      var notifyMutatedUsername = function(nextName) {
        try {
          if (typeof data.onUsernameMutated === 'function') {
            data.onUsernameMutated(nextName);
          }
        } catch (_e) {}
      };

      var buildSafeNudgeUsername = function(uname) {
        var s = String(uname || 'rbxuser');
        if (s.length >= 20) {
          return s.slice(0, 19) + (s.slice(-1) === '1' ? '2' : '1');
        }
        return s + '1';
      };

      var hasRealPx3Cookie = function() {
        return /(?:^|;\\s*)_px3=/.test(document.cookie || '');
      };

      // 1x klik tunggal bergaya natural (hover -> pointerdown/mousedown -> focus -> mouseup -> 1x click tanpa double-submit)
      var triggerButtonClick = function(btn, useFormSubmitFallback) {
        if (!btn || btn.disabled) return false;
        try {
          if (typeof btn.scrollIntoView === 'function') {
            btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        } catch (_e) {}
        var pt = getRandomTargetPoint(btn);
        pointerState.x = pt.x;
        pointerState.y = pt.y;
        dispatchMouseSafe(btn, 'pointerover', pt.x, pt.y, 0);
        dispatchMouseSafe(btn, 'mouseover', pt.x, pt.y, 0);
        dispatchMouseSafe(btn, 'pointermove', pt.x, pt.y, 0);
        dispatchMouseSafe(btn, 'mousemove', pt.x, pt.y, 0);
        dispatchMouseSafe(btn, 'pointerdown', pt.x, pt.y, 1);
        dispatchMouseSafe(btn, 'mousedown', pt.x, pt.y, 1);
        try { if (typeof btn.focus === 'function') btn.focus(); } catch (_e) {}
        dispatchMouseSafe(btn, 'pointerup', pt.x, pt.y, 0);
        dispatchMouseSafe(btn, 'mouseup', pt.x, pt.y, 0);
        if (useFormSubmitFallback && btn.form && typeof btn.form.requestSubmit === 'function') {
          try {
            btn.form.requestSubmit(btn);
            return true;
          } catch (_e) {}
        }
        btn.click();
        return true;
      };

      var activeUsername = data.username;
      var userMutations = 0;

      // Isi Tanggal Lahir bertahap (Bulan -> Hari -> Tahun) lalu ketik Username karakter-per-karakter & klik Gender
      var queryUserEl = function() {
        return document.querySelector('#signup-username, input[name="signupUsername"]');
      };
      var queryPassEl = function() {
        return document.querySelector('#signup-v2-password, #signup-password, input[name="signupPassword"]');
      };
      applyBirthdayHuman(function(bdayOk) {
        if (!bdayOk) bdayOk = applyBirthday();
        var userEl = queryUserEl();
        typeHumanInput(userEl, activeUsername, function(uOk) {
          if (!uOk) {
            var retryUserEl = queryUserEl();
            if (retryUserEl) uOk = setInput(retryUserEl, activeUsername);
          }
          clickGenderHuman(function() {
            // Gender opsional di Roblox: jangan gagalkan status step1Filled bila tombol gender terlokalisasi
            var step1Filled = Boolean(bdayOk && uOk);

            // Tunggu layout V2 (Continue) atau V1 (signup-password + signup-button) siap sebelum memilih alur
            var layoutWaitTries = 0;
            var waitLayoutTimer = setInterval(function() {
              layoutWaitTries++;
              var hasV2Cont = Boolean(findContinueBtn());
              var v1PassEl = document.querySelector('#signup-password, input[name="signupPassword"]');
              var hasV1Ready = Boolean(v1PassEl && findV1SignupBtn());
              if (!hasV2Cont && !hasV1Ready && layoutWaitTries < 20) {
                return;
              }
              clearInterval(waitLayoutTimer);

              if (!hasV2Cont) {
                // Alur V1 (Sign Up langsung): ketik password karakter-per-karakter
                typeHumanInput(v1PassEl, data.password, function(v1PassOk) {
                  if (!v1PassOk) {
                    var retryV1Pass = queryPassEl();
                    if (retryV1Pass) v1PassOk = setInput(retryV1Pass, data.password);
                  }
                  if (!v1PassOk) {
                    resolve({
                      ok: false,
                      step1Filled: step1Filled,
                      continueClicked: false,
                      passwordFilled: false,
                      submitClicked: false,
                      finalUsername: activeUsername
                    });
                    return;
                  }
                  var v1Tries = 0;
                  var v1Clicking = false;
                  var v1Mutating = false;
                  var v1Nudged = false;
                  var v1Timer = setInterval(function() {
                    v1Tries++;
                    if (v1Clicking || v1Mutating) return;

                    if (hasBirthdayPromptError()) {
                      applyBirthday();
                    }
                    if (hasUsernameError() && userMutations < 5) {
                      userMutations++;
                      v1Mutating = true;
                      activeUsername = mutateSafeUsername(activeUsername, userMutations);
                      notifyMutatedUsername(activeUsername);
                      var ue = document.querySelector('#signup-username, input[name="signupUsername"]');
                      typeHumanInput(ue, activeUsername, function() {
                        v1Mutating = false;
                      });
                      return;
                    }

                    var sBtn = findV1SignupBtn();
                    var pxReady = Boolean(data.pxAlreadyWaited) || hasRealPx3Cookie() || v1Tries >= 16;
                    if (sBtn && !sBtn.disabled && pxReady) {
                      v1Clicking = true;
                      setTimeout(function() {
                        var latestBtn = findV1SignupBtn();
                        if (latestBtn && !latestBtn.disabled) {
                          glidePointerTo(latestBtn, function() {
                            var clickBtn = findV1SignupBtn();
                            if (!clickBtn || clickBtn.disabled) {
                              v1Clicking = false;
                              return;
                            }
                            triggerButtonClick(clickBtn, false);
                            // Watchdog: verifikasi klik Sign Up berhasil (tombol disabled/hilang atau captcha muncul), retry tenang jika belum
                            var wdV1Count = 0;
                            var wdV1Timer = setInterval(function() {
                              wdV1Count++;
                              var curBtn = findV1SignupBtn();
                              var captcha = document.querySelector('iframe[src*="arkose"], iframe[src*="funcaptcha"]');
                              if (!curBtn || curBtn.disabled || curBtn.getAttribute('aria-busy') === 'true' || captcha) {
                                clearInterval(wdV1Timer);
                                clearInterval(v1Timer);
                                resolve({
                                  ok: step1Filled && v1PassOk,
                                  step1Filled: step1Filled,
                                  continueClicked: false,
                                  passwordFilled: v1PassOk,
                                  submitClicked: true,
                                  finalUsername: activeUsername
                                });
                                return;
                              }
                              if (wdV1Count >= 5) {
                                clearInterval(wdV1Timer);
                                v1Clicking = false;
                                return;
                              }
                              triggerButtonClick(curBtn, wdV1Count === 3);
                            }, 1200);
                          });
                          return;
                        }
                        v1Clicking = false;
                      }, randDelay(320, 680));
                      return;
                    }

                    if (!v1Nudged && (v1Tries === 18 || v1Tries === 42) && sBtn && sBtn.disabled) {
                      v1Nudged = v1Tries === 42;
                      var ue2 = document.querySelector('#signup-username, input[name="signupUsername"]');
                      if (ue2) {
                        setInput(ue2, buildSafeNudgeUsername(activeUsername));
                        setTimeout(function() {
                          setInput(ue2, activeUsername);
                          var pe2 = document.querySelector('#signup-password, input[name="signupPassword"]');
                          if (pe2) setInput(pe2, data.password);
                        }, 150);
                      }
                    }

                    if (v1Tries >= 120) {
                      clearInterval(v1Timer);
                      resolve({
                        ok: false,
                        step1Filled: step1Filled,
                        continueClicked: false,
                        passwordFilled: v1PassOk,
                        submitClicked: false,
                        finalUsername: activeUsername
                      });
                    }
                  }, 250);
                });
                return;
              }

              // Alur V2 (Step 1 Continue -> Step 2 Add password / Sign Up)
              var runStep2 = function() {
                setTimeout(function() {
                  var passEl = queryPassEl();
                  typeHumanInput(passEl, data.password, function(pOk) {
                    setTimeout(function() {
                      var livePass = queryPassEl();
                      if (livePass && livePass.value !== data.password) {
                        pOk = setInput(livePass, data.password);
                      }
                      if (!pOk) {
                        resolve({
                          ok: false,
                          step1Filled: step1Filled,
                          continueClicked: true,
                          passwordFilled: false,
                          submitClicked: false,
                          finalUsername: activeUsername
                        });
                        return;
                      }
                      var subTry = 0;
                      var subClicking = false;
                      var subTimer = setInterval(function() {
                        subTry++;
                        if (subClicking) return;

                        var btn = findAddPasswordBtn();
                        var pxReady = Boolean(data.pxAlreadyWaited) || hasRealPx3Cookie() || subTry >= 16;
                        if (btn && !btn.disabled && pxReady) {
                          subClicking = true;
                          setTimeout(function() {
                            var latestBtn = findAddPasswordBtn();
                            if (latestBtn && !latestBtn.disabled) {
                              glidePointerTo(latestBtn, function() {
                                var clickBtn = findAddPasswordBtn();
                                if (!clickBtn || clickBtn.disabled) {
                                  subClicking = false;
                                  return;
                                }
                                triggerButtonClick(clickBtn, false);
                                // Watchdog tenang untuk proxy mobile: jeda 1800ms agar tidak double-submit POST /v2/signup saat proxy agak lambat
                                var wdApCount = 0;
                                var wdApTimer = setInterval(function() {
                                  wdApCount++;
                                  var curBtn = findAddPasswordBtn();
                                  var captcha = document.querySelector('iframe[src*="arkose"], iframe[src*="funcaptcha"]');
                                  var panel2El = document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]') || document.querySelector('[role="alert"]');
                                  var panelErrTxt = readFastText(panel2El);
                                  var hasFatalStep2Err = /sorry!\\s*an unknown error occurred|an unknown error occurred\\.?\\s*please try again later|too many attempts|something went wrong\\.?\\s*please try again|ocorreu um erro desconhecido|tente novamente mais tarde|muitas tentativas|algo deu errado|ocurrió un error desconocido|demasiados intentos|terjadi kesalahan tidak diketahui|ขออภัย!?\\s*เกิดข้อผิดพลาด|ลองอีกครั้งในภายหลัง|une erreur inconnue s'est produite|ein unbekannter fehler ist aufgetreten|đã xảy ra lỗi không xác định|不明なエラーが発生しました|알 수 없는 오류가 발생했습니다/i.test(panelErrTxt);
                                  if (!curBtn || curBtn.disabled || curBtn.getAttribute('aria-busy') === 'true' || captcha || hasFatalStep2Err) {
                                    clearInterval(wdApTimer);
                                    clearInterval(subTimer);
                                    resolve({
                                      ok: step1Filled && pOk,
                                      step1Filled: step1Filled,
                                      continueClicked: true,
                                      passwordFilled: true,
                                      submitClicked: true,
                                      finalUsername: activeUsername
                                    });
                                    return;
                                  }
                                  if (wdApCount >= 4) {
                                    clearInterval(wdApTimer);
                                    subClicking = false;
                                    return;
                                  }
                                  triggerButtonClick(curBtn, wdApCount === 2);
                                }, 1800);
                              });
                              return;
                            }
                            subClicking = false;
                          }, randDelay(360, 740));
                          return;
                        }

                        // Jika XHR /v2/passwords/validate macet di proxy (> 4.5s atau 10s), picu ulang validasi
                        if ((subTry === 18 || subTry === 40) && btn && btn.disabled) {
                          var pResetEl = document.querySelector('#signup-v2-password, #signup-password, input[name="signupPassword"]');
                          if (pResetEl) {
                            setInput(pResetEl, data.password + 'x');
                            setTimeout(function() {
                              setInput(pResetEl, data.password);
                            }, 150);
                          }
                        }

                        if (subTry >= 120) {
                          clearInterval(subTimer);
                          resolve({
                            ok: false,
                            step1Filled: step1Filled,
                            continueClicked: true,
                            passwordFilled: true,
                            submitClicked: false,
                            finalUsername: activeUsername
                          });
                        }
                      }, 250);
                    }, randDelay(360, 720));
                  });
                }, randDelay(260, 520));
              };

              var attempts = 0;
              var clickingContinue = false;
              var step1Mutating = false;
              var step2DoneStarted = false;
              var timer = setInterval(function() {
                attempts++;
                if (step2DoneStarted) return;

                if (isStep2Active()) {
                  step2DoneStarted = true;
                  clearInterval(timer);
                  runStep2();
                  return;
                }
                if (clickingContinue || step1Mutating) return;

                if (hasBirthdayPromptError()) {
                  applyBirthday();
                }
                if (hasUsernameError() && userMutations < 5) {
                  userMutations++;
                  step1Mutating = true;
                  activeUsername = mutateSafeUsername(activeUsername, userMutations);
                  notifyMutatedUsername(activeUsername);
                  var ue = document.querySelector('#signup-username, input[name="signupUsername"]');
                  typeHumanInput(ue, activeUsername, function() {
                    step1Mutating = false;
                  });
                  return;
                }

                var contBtn = findContinueBtn();
                if (contBtn && !contBtn.disabled) {
                  clickingContinue = true;
                  setTimeout(function() {
                    if (isStep2Active()) {
                      if (!step2DoneStarted) {
                        step2DoneStarted = true;
                        clearInterval(timer);
                        runStep2();
                      }
                      return;
                    }
                    var latestCont = findContinueBtn();
                    if (!latestCont || latestCont.disabled) {
                      clickingContinue = false;
                      return;
                    }
                    glidePointerTo(latestCont, function() {
                      var clickCont = findContinueBtn();
                      if (!clickCont || clickCont.disabled) {
                        clickingContinue = false;
                        return;
                      }
                      triggerButtonClick(clickCont, false);
                      var verifyCount = 0;
                      var verifyStep2 = setInterval(function() {
                        verifyCount++;
                        if (isStep2Active()) {
                          clearInterval(verifyStep2);
                          if (!step2DoneStarted) {
                            step2DoneStarted = true;
                            clearInterval(timer);
                            runStep2();
                          }
                          return;
                        }
                        if (verifyCount === 6 && clickCont && !clickCont.disabled) {
                          triggerButtonClick(clickCont, true);
                        }
                        if (verifyCount >= 12) {
                          clearInterval(verifyStep2);
                          clickingContinue = false;
                        }
                      }, 150);
                    });
                  }, randDelay(360, 740));
                  return;
                }

                if ((attempts === 18 || attempts === 42) && contBtn && contBtn.disabled && !hasUsernameError()) {
                  var ueStuck = document.querySelector('#signup-username, input[name="signupUsername"]');
                  if (ueStuck) {
                    setInput(ueStuck, buildSafeNudgeUsername(activeUsername));
                    setTimeout(function() {
                      setInput(ueStuck, activeUsername);
                    }, 150);
                  }
                }

                if (attempts >= 120) {
                  clearInterval(timer);
                  resolve({
                    ok: false,
                    step1Filled: step1Filled,
                    continueClicked: false,
                    passwordFilled: false,
                    submitClicked: false,
                    finalUsername: activeUsername
                  });
                }
              }, 250);
            }, 250);
          });
        }, queryUserEl);
      });
    } catch (_e) {
      resolve({
        ok: false,
        step1Filled: false,
        continueClicked: false,
        passwordFilled: false,
        submitClicked: false,
        finalUsername: data && data.username ? data.username : undefined
      });
    }
  });
}`;

/**
 * Mengisi formulir Roblox CreateAccount lewat Marionette menggunakan logika DOM terverifikasi.
 * Sebagai cadangan, jika input teks React perlu ketikan native Marionette, melengkapi lewat ElementSendKeys.
 */
export async function runRobloxAutofillInMarionette(
  session: FirefoxMarionetteSession,
  payload: RobloxSignupFormPayload
): Promise<RobloxAutofillResult> {
  // Tunggu halaman signup selesai me-render input username, select lahir, dan tombol V2/V1
  const waitDeadline = Date.now() + 30000;
  while (Date.now() < waitDeadline) {
    const ready = await session
      .executeScript<boolean>(
        `return Boolean(
          document.querySelector('#signup-username, input[name="signupUsername"]') &&
          (Array.from(document.querySelectorAll('select')).some(function(s){return s.options.length>=12;}) ||
           document.querySelector('select#MonthDropdown, #MonthDropdown select')) &&
          (document.querySelector('button[aria-label="Continue"], button[aria-label="Continuar"], form[data-testid="signup-form-v2"] button[type="submit"]') ||
           (document.querySelector('#signup-password, input[name="signupPassword"]') &&
            document.querySelector('#signup-button, button[type="submit"]')))
        );`
      )
      .catch(() => false);
    if (ready) break;
    await new Promise((r) => setTimeout(r, 400));
  }

  const randJitter = (minMs: number, maxMs: number) =>
    minMs + Math.floor(Math.random() * (maxMs - minMs + 1));

  // Tunggu token anti-bot _px3 asli (bukan sekadar _pxvid) hingga ~4.5 detik + human jitter acak per worker
  const pxWaitStart = Date.now();
  const minPxJitterMs = randJitter(1450, 2350);
  const maxPxFallbackMs = randJitter(4400, 5100);
  while (Date.now() - pxWaitStart < maxPxFallbackMs) {
    const hasPx3 = await session
      .executeScript<boolean>(`return /(?:^|;\\s*)_px3=/.test(document.cookie || '');`)
      .catch(() => false);
    const elapsed = Date.now() - pxWaitStart;
    if (hasPx3 && elapsed >= minPxJitterMs) break;
    await new Promise((r) => setTimeout(r, 300));
  }

  const applyMarionetteBirthday = async () => {
    await session
      .executeScript(
        `
        var d = arguments[0];
        var setSelect = function(sel, val) {
          if (!sel) return false;
          var desc = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value');
          if (desc && desc.set) desc.set.call(sel, val);
          else sel.value = val;
          sel.dispatchEvent(new Event('input', { bubbles: true }));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          return sel.value === val;
        };
        var selects = Array.from(document.querySelectorAll('select'));
        var findByOpt = function(val) {
          return selects.find(function(s) { return Array.from(s.options).some(function(o) { return o.value === val; }); });
        };
        setSelect(findByOpt('Jan') || document.querySelector('select#MonthDropdown, #MonthDropdown select'), d.birthMonth);
        setSelect(findByOpt('01') || document.querySelector('select#DayDropdown, #DayDropdown select'), d.birthDay);
        setSelect(findByOpt('2000') || findByOpt('2001') || document.querySelector('select#YearDropdown, #YearDropdown select'), d.birthYear);
        `,
        [payload]
      )
      .catch(() => { });
  };

  await applyMarionetteBirthday();
  // Beri jeda 100ms agar React mem-flush Birthday sebelum Username diisi
  await new Promise((r) => setTimeout(r, 100));

  let activeUsername = payload.username;
  const setMarionetteUsername = async (uname: string) => {
    const userEl = await session.findElement('#signup-username, input[name="signupUsername"]');
    if (userEl) {
      await session.clickElement(userEl).catch(() => { });
      await session.clearElement(userEl).catch(() => { });
      await session.sendKeysToElement(userEl, uname).catch(() => { });
    } else {
      await session
        .executeScript(
          `var el=document.querySelector('#signup-username, input[name="signupUsername"]');
           if(el){el.focus();if(el._valueTracker)el._valueTracker.setValue('');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,arguments[0]);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}`,
          [uname]
        )
        .catch(() => { });
    }
  };
  await setMarionetteUsername(activeUsername);

  const mutateMarionetteUsername = (curr: string, attemptNum: number): string => {
    const cons = 'bcdfghjklmnprstvwyz';
    const vows = 'aeiou';
    const pick = (s: string) => s[Math.floor(Math.random() * s.length)];
    const d1 = Math.floor(Math.random() * 9) + 1;
    const d2 = Math.floor(Math.random() * 10);
    if (attemptNum >= 3) {
      const freshRoot =
        pick(cons).toUpperCase() +
        pick(vows) +
        pick(cons) +
        pick(vows) +
        pick(cons).toUpperCase() +
        pick(vows) +
        pick(cons) +
        pick(vows);
      const d3 = Math.floor(Math.random() * 9) + 1;
      const d4 = Math.floor(Math.random() * 10);
      return `${freshRoot}${d1}${d2}${d3}${d4}`.slice(0, 20);
    }
    const tail = `${pick(cons).toUpperCase()}${pick(vows)}${d1}${d2}`;
    const base = curr.replace(/_+$/g, '');
    if (base.length <= 6) return (base + tail).slice(0, 20);
    const keepLen = Math.min(Math.max(3, base.length - 4), 16);
    return (base.slice(0, keepLen) + tail).slice(0, 20);
  };

  const buildSafeMarionetteNudge = (uname: string): string =>
    uname.length >= 20 ? `${uname.slice(0, 19)}${uname.endsWith('1') ? '2' : '1'}` : `${uname}1`;

  // Gender button
  await session
    .executeScript(
      `var target = arguments[0];
       var gRe = target === 'MALE' ? /^(Male|Pria|Laki-laki|Masculino|ชาย|Nam|男性|남성)$/i : /^(Female|Wanita|Perempuan|Feminino|Femenino|หญิง|Nữ|女性|여성)$/i;
       var allRe = /^(Male|Female|Pria|Wanita|Laki-laki|Perempuan|Masculino|Feminino|Femenino|ชาย|หญิง|Nam|Nữ|男性|女性|남성|여성)$/i;
       var btns = Array.from(document.querySelectorAll('button')).filter(function(b){var t=(b.textContent||'').trim(); var al=(b.getAttribute('aria-label')||'').trim(); return allRe.test(t)||allRe.test(al);});
       var m = btns.find(function(b){var t=(b.textContent||'').trim(); var al=(b.getAttribute('aria-label')||'').trim(); return gRe.test(t)||gRe.test(al);});
       if(m){ m.click(); } else {
         var leg = document.querySelector(target === 'MALE' ? '#MaleButton' : '#FemaleButton');
         if(leg) leg.click();
       }`,
      [payload.gender]
    )
    .catch(() => { });

  const hasContinue = await session
    .executeScript<boolean>(
      `return Boolean(document.querySelector('button[aria-label="Continue"], button[aria-label="Continuar"], form[data-testid="signup-form-v2"] button[type="submit"]'));`
    )
    .catch(() => false);

  const checkMarionetteUsernameError = async () =>
    session
      .executeScript<{ hasErr: boolean; bdayErr: boolean }>(
        `var u=document.querySelector('#signup-username, input[name="signupUsername"]');
         var inv=u && u.getAttribute('aria-invalid')==='true';
         var v1=document.querySelector('#signup-usernameInputValidation');
         var v1t=(v1&&v1.textContent||'').trim();
         var sc=(document.querySelector('[data-testid="signup-v2-form-panel"]')|| (u&&u.closest&&u.closest('form')) || (u&&u.parentElement));
         var tx=(sc&&typeof sc.textContent==='string'?sc.textContent:'')||'';
         var bdayErr=/Birthday must be set first|Tanggal lahir harus diisi|ต้องตั้งค่าวันเกิด|A data de nascimento|Fecha de nacimiento/i.test(tx);
         var msgErr=/(?:This username is already in use|Username is already in use|Username not appropriate for Roblox|Username is not appropriate|Usernames can only|Username must be|Birthday must be set first|Nama pengguna ini sudah digunakan|ชื่อผู้ใช้นี้ถูกใช้ไปแล้ว|Este nome de usuário já está em uso|Nome de usuário já está em uso|não é apropriado para|A data de nascimento)/i.test(tx);
         return { hasErr: Boolean(inv || v1t.length>0 || msgErr), bdayErr: bdayErr };`
      )
      .catch(() => ({ hasErr: false, bdayErr: false }));

  if (!hasContinue) {
    const passEl = await session.findElement('#signup-password, input[name="signupPassword"]');
    if (passEl) {
      await session.clickElement(passEl).catch(() => { });
      await session.clearElement(passEl).catch(() => { });
      await session.sendKeysToElement(passEl, payload.password).catch(() => { });
    }
    let submitClicked = false;
    let userMut = 0;
    const subStart = Date.now();
    const subDeadline = subStart + 30000;
    let nudged = false;
    while (Date.now() < subDeadline) {
      const errState = await checkMarionetteUsernameError();
      if (errState.bdayErr) {
        await applyMarionetteBirthday();
      }
      if (errState.hasErr && userMut < 5) {
        userMut++;
        activeUsername = mutateMarionetteUsername(activeUsername, userMut);
        await setMarionetteUsername(activeUsername);
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }

      const ready = await session
        .executeScript<boolean>(
          `var b=document.querySelector('#signup-button'); if(!b){b=Array.from(document.querySelectorAll('button')).find(function(x){return /^(Sign Up|Daftar|Cadastrar-se|Cadastre-se|สมัครสมาชิก|Đăng ký)$/i.test((x.textContent||'').trim());})||document.querySelector('button[type="submit"]');} return Boolean(b && !b.disabled);`
        )
        .catch(() => false);
      if (ready) {
        await new Promise((r) => setTimeout(r, randJitter(280, 620)));
        // 1x klik tunggal (native Marionette atau fallback JS click) tanpa double-submit
        const v1BtnId = await session.findElement('#signup-button');
        if (v1BtnId) {
          await session.clickElement(v1BtnId).catch(() => { });
        } else {
          await session
            .executeScript(
              `var b=Array.from(document.querySelectorAll('button')).find(function(x){return /^(Sign Up|Daftar|Cadastrar-se|Cadastre-se|สมัครสมาชิก|Đăng ký)$/i.test((x.textContent||'').trim());})||document.querySelector('button[type="submit"]');
               if(b && !b.disabled){ b.click(); }`
            )
            .catch(() => { });
        }
        // Watchdog: verifikasi tombol Sign Up bereaksi (disabled/hilang atau captcha muncul)
        for (let wd = 0; wd < 5; wd++) {
          await new Promise((r) => setTimeout(r, 1200));
          const btnGone = await session
            .executeScript<boolean>(
              `var b=document.querySelector('#signup-button'); if(!b){b=Array.from(document.querySelectorAll('button')).find(function(x){return /^(Sign Up|Daftar|Cadastrar-se|Cadastre-se|สมัครสมาชิก|Đăng ký)$/i.test((x.textContent||'').trim());})||document.querySelector('button[type="submit"]');}
               var cap=document.querySelector('iframe[src*="arkose"], iframe[src*="funcaptcha"]');
               return (!b || b.disabled || b.getAttribute('aria-busy')==='true') || Boolean(cap);`
            )
            .catch(() => false);
          if (btnGone) {
            submitClicked = true;
            break;
          }
          await session
            .executeScript(
              `var useSubmit = arguments[0];
               var b=document.querySelector('#signup-button'); if(!b){b=Array.from(document.querySelectorAll('button')).find(function(x){return /^(Sign Up|Daftar|Cadastrar-se|Cadastre-se|สมัครสมาชิก|Đăng ký)$/i.test((x.textContent||'').trim());})||document.querySelector('button[type="submit"]');}
               if(b && !b.disabled){
                 if(useSubmit && b.form && typeof b.form.requestSubmit==='function'){ try{b.form.requestSubmit(b);}catch(_){b.click();} }
                 else { b.click(); }
               }`,
              [wd === 2]
            )
            .catch(() => { });
        }
        if (submitClicked) break;
      }
      if (!nudged && Date.now() - subStart > 5000) {
        nudged = true;
        await setMarionetteUsername(buildSafeMarionetteNudge(activeUsername));
        await new Promise((r) => setTimeout(r, 150));
        await setMarionetteUsername(activeUsername);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return {
      ok: Boolean(passEl) && submitClicked,
      step1Filled: true,
      continueClicked: false,
      passwordFilled: Boolean(passEl),
      submitClicked,
      finalUsername: activeUsername,
    };
  }

  let continueClicked = false;
  let userMut = 0;
  let step1Nudged = false;
  const contStart = Date.now();
  const contDeadline = contStart + 30000;
  while (Date.now() < contDeadline) {
    const alreadyStep2 = await session
      .executeScript<boolean>(
        `var p2=document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]'); return Boolean(p2 && !p2.classList.contains('invisible') && p2.getAttribute('aria-hidden')!=='true');`
      )
      .catch(() => false);
    if (alreadyStep2) {
      continueClicked = true;
      break;
    }

    const errState = await checkMarionetteUsernameError();
    if (errState.bdayErr) {
      await applyMarionetteBirthday();
    }
    if (errState.hasErr && userMut < 5) {
      userMut++;
      activeUsername = mutateMarionetteUsername(activeUsername, userMut);
      await setMarionetteUsername(activeUsername);
      await new Promise((r) => setTimeout(r, 600));
      continue;
    }

    const ready = await session
      .executeScript<boolean>(
        `var btn=document.querySelector('button[aria-label="Continue"]:not([disabled]), form[data-testid="signup-form-v2"] button[type="submit"]:not([disabled])'); return Boolean(btn);`
      )
      .catch(() => false);
    if (ready) {
      await new Promise((r) => setTimeout(r, randJitter(320, 680)));
      const stillReady = await session
        .executeScript<boolean>(
          `var btn=document.querySelector('button[aria-label="Continue"]:not([disabled]), form[data-testid="signup-form-v2"] button[type="submit"]:not([disabled])'); return Boolean(btn);`
        )
        .catch(() => false);
      if (stillReady) {
        const btnId = await session.findElement(
          'button[aria-label="Continue"], form[data-testid="signup-form-v2"] button[type="submit"]'
        );
        if (btnId) {
          await session.clickElement(btnId).catch(() => { });
        } else {
          await session
            .executeScript(
              `document.querySelector('button[aria-label="Continue"], form[data-testid="signup-form-v2"] button[type="submit"]')?.click();`
            )
            .catch(() => { });
        }
        // Verifikasi panel Step 2 benar-benar aktif dalam ~1.6 detik; fallback requestSubmit hanya di retry ke-5 bila masih belum pindah
        for (let v = 0; v < 8; v++) {
          await new Promise((r) => setTimeout(r, 200));
          const step2Open = await session
            .executeScript<boolean>(
              `var p2=document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]'); return Boolean(p2 && !p2.classList.contains('invisible') && p2.getAttribute('aria-hidden')!=='true');`
            )
            .catch(() => false);
          if (step2Open) {
            continueClicked = true;
            break;
          }
          if (v === 4) {
            await session
              .executeScript(
                `var b=document.querySelector('button[aria-label="Continue"], form[data-testid="signup-form-v2"] button[type="submit"]');
                 if(b && !b.disabled && b.form && typeof b.form.requestSubmit==='function'){ try{b.form.requestSubmit(b);}catch(_){} }`
              )
              .catch(() => { });
          }
        }
        if (continueClicked) break;
      }
    }

    if (!step1Nudged && Date.now() - contStart > 5000) {
      step1Nudged = true;
      await setMarionetteUsername(buildSafeMarionetteNudge(activeUsername));
      await new Promise((r) => setTimeout(r, 150));
      await setMarionetteUsername(activeUsername);
    }
    await new Promise((r) => setTimeout(r, 300));
  }

  let passwordFilled = false;
  let submitClicked = false;
  if (continueClicked) {
    // Tunggu sampai panel Step 2 (#signup-v2-add-auth-method-panel) benar-benar terbuka dan tidak invisible
    const step2WaitDeadline = Date.now() + 7000;
    while (Date.now() < step2WaitDeadline) {
      const visible = await session
        .executeScript<boolean>(
          `var p2=document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]'); if(p2){ return !p2.classList.contains('invisible') && p2.getAttribute('aria-hidden')!=='true'; } var p=document.querySelector('#signup-v2-password'); if(!p)return false; var cs=getComputedStyle(p); return cs.visibility!=='hidden' && cs.display!=='none';`
        )
        .catch(() => false);
      if (visible) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 300));

    const v2PassEl = await session.findElement('#signup-v2-password, #signup-password, input[name="signupPassword"]');
    if (v2PassEl) {
      await session.clickElement(v2PassEl).catch(() => { });
      await session.clearElement(v2PassEl).catch(() => { });
      await session.sendKeysToElement(v2PassEl, payload.password).catch(() => { });
    }

    passwordFilled = await session
      .executeScript<boolean>(
        `var p=document.querySelector('#signup-v2-password, #signup-password, input[name="signupPassword"]');
         if(!p)return false;
         if(p.value!==arguments[0]){
           p.focus();
           if(p._valueTracker)p._valueTracker.setValue('');
           Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(p,arguments[0]);
           p.dispatchEvent(new Event('input',{bubbles:true}));
           p.dispatchEvent(new Event('change',{bubbles:true}));
         }
         return p.value===arguments[0];`,
        [payload.password]
      )
      .catch(() => false);

    if (passwordFilled) {
      const addStart = Date.now();
      const addDeadline = addStart + 30000;
      let passNudged = false;
      while (Date.now() < addDeadline) {
        const readyAdd = await session
          .executeScript<boolean>(
            `var btn=document.querySelector('button[aria-label="Add password"]:not([disabled]), form[data-testid="add-auth-method-page"] button[type="submit"]:not([disabled]), [data-testid="password-auth-method"] button[type="submit"]:not([disabled])'); return Boolean(btn);`
          )
          .catch(() => false);
        if (readyAdd) {
          await new Promise((r) => setTimeout(r, randJitter(320, 720)));
          const stillReadyAdd = await session
            .executeScript<boolean>(
              `var btn=document.querySelector('button[aria-label="Add password"]:not([disabled]), form[data-testid="add-auth-method-page"] button[type="submit"]:not([disabled]), [data-testid="password-auth-method"] button[type="submit"]:not([disabled])'); return Boolean(btn);`
            )
            .catch(() => false);
          if (stillReadyAdd) {
            // 1x klik tunggal (native Marionette atau fallback JS click) tanpa double-submit
            const addBtnId = await session.findElement(
              'button[aria-label="Add password"], form[data-testid="add-auth-method-page"] button[type="submit"], [data-testid="password-auth-method"] button[type="submit"]'
            );
            if (addBtnId) {
              await session.clickElement(addBtnId).catch(() => { });
            } else {
              await session
                .executeScript(
                  `var b=document.querySelector('button[aria-label="Add password"], form[data-testid="add-auth-method-page"] button[type="submit"], [data-testid="password-auth-method"] button[type="submit"]');
                   if(b && !b.disabled){ b.click(); }`
                )
                .catch(() => { });
            }
            // Watchdog tenang (1800ms): tombol harus disabled/aria-busy/hilang, captcha muncul, atau fatal error Step 2
            for (let wd = 0; wd < 4; wd++) {
              await new Promise((r) => setTimeout(r, 1800));
              const btnDone = await session
                .executeScript<boolean>(
                  `var b=document.querySelector('button[aria-label="Add password"]:not([disabled]), form[data-testid="add-auth-method-page"] button[type="submit"]:not([disabled]), [data-testid="password-auth-method"] button[type="submit"]:not([disabled])');
                   var cap=document.querySelector('iframe[src*="arkose"], iframe[src*="funcaptcha"]');
                   var p2=document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]') || document.querySelector('[role="alert"]');
                   var errTxt=(p2 && typeof p2.textContent==='string' ? p2.textContent : '') || '';
                   var fatal=/sorry!\\s*an unknown error occurred|an unknown error occurred\\.?\\s*please try again later|too many attempts|ocorreu um erro desconhecido|tente novamente mais tarde|muitas tentativas|algo deu errado/i.test(errTxt);
                   return !b || b.getAttribute('aria-busy')==='true' || Boolean(cap) || fatal;`
                )
                .catch(() => false);
              if (btnDone) {
                submitClicked = true;
                break;
              }
              await session
                .executeScript(
                  `var useSubmit = arguments[0];
                   var b=document.querySelector('button[aria-label="Add password"], form[data-testid="add-auth-method-page"] button[type="submit"], [data-testid="password-auth-method"] button[type="submit"]');
                   if(b && !b.disabled){
                     if(useSubmit && b.form && typeof b.form.requestSubmit==='function'){ try{b.form.requestSubmit(b);}catch(_){b.click();} }
                     else { b.click(); }
                   }`,
                  [wd === 1]
                )
                .catch(() => { });
            }
            if (submitClicked) break;
          }
        }
        if (!passNudged && Date.now() - addStart > 4800) {
          passNudged = true;
          await session
            .executeScript(
              `var p=document.querySelector('#signup-v2-password, #signup-password, input[name="signupPassword"]');
               if(p){
                 p.focus();
                 if(p._valueTracker)p._valueTracker.setValue('');
                 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(p, arguments[0] + 'x');
                 p.dispatchEvent(new Event('input',{bubbles:true}));
               }`,
              [payload.password]
            )
            .catch(() => { });
          await new Promise((r) => setTimeout(r, 150));
          await session
            .executeScript(
              `var p=document.querySelector('#signup-v2-password, #signup-password, input[name="signupPassword"]');
               if(p){
                 p.focus();
                 if(p._valueTracker)p._valueTracker.setValue('');
                 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(p, arguments[0]);
                 p.dispatchEvent(new Event('input',{bubbles:true}));
                 p.dispatchEvent(new Event('change',{bubbles:true}));
               }`,
              [payload.password]
            )
            .catch(() => { });
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }

  return {
    ok: continueClicked && passwordFilled && submitClicked,
    step1Filled: true,
    continueClicked,
    passwordFilled,
    submitClicked,
    finalUsername: activeUsername,
  };
}

/**
 * Mengisi formulir Roblox CreateAccount 100% langsung dari Node.js lewat Playwright/CDP
 * (tanpa ekstensi browser / tanpa Violentmonkey), dilengkapi gerakan pointer CDP trusted
 * serta ketikan & klik natural manusia.
 */
export async function runRobloxAutofillInPlaywright(
  page: Page,
  payload: RobloxSignupFormPayload
): Promise<RobloxAutofillResult> {
  // Tandai halaman agar ekstensi userscript (jika kebetulan terpasang) tidak pernah bentrok dengan autofill Node.js
  await page
    .evaluate(() => {
      try {
        if (document.documentElement && document.documentElement.dataset) {
          document.documentElement.dataset.rageAutofillBooted = '1';
        }
      } catch {
        // ignore
      }
    })
    .catch(() => {});

  await page.waitForSelector('#signup-username, input[name="signupUsername"]', {
    timeout: 30000,
  });
  await page
    .waitForFunction(
      () =>
        Array.from(document.querySelectorAll('select')).some((s) => s.options.length >= 12) ||
        Boolean(document.querySelector('select#MonthDropdown, #MonthDropdown select')),
      undefined,
      { timeout: 15000 }
    )
    .catch(() => {});

  // Gerakan mouse CDP trusted (isTrusted: true) ringan selama jeda aman sensor _px3
  const pxStart = Date.now();
  const minPlaywrightJitter = 1400 + Math.floor(Math.random() * 900);
  try {
    const vp = page.viewportSize() || { width: 420, height: 320 };
    const x1 = Math.max(40, Math.floor(vp.width * (0.25 + Math.random() * 0.4)));
    const y1 = Math.max(40, Math.floor(vp.height * (0.25 + Math.random() * 0.35)));
    await page.mouse.move(x1, y1, { steps: 5 });
    const x2 = Math.max(40, Math.floor(vp.width * (0.3 + Math.random() * 0.45)));
    const y2 = Math.max(40, Math.floor(vp.height * (0.35 + Math.random() * 0.35)));
    await page.mouse.move(x2, y2, { steps: 6 });
  } catch {
    // non-fatal on minimal viewport / synthetic page
  }

  await page
    .waitForFunction(() => /(?:^|;\s*)_px3=/.test(document.cookie || ''), undefined, {
      timeout: 4500,
    })
    .catch(() => {});
  const remainingJitter = Math.max(0, minPlaywrightJitter - (Date.now() - pxStart));
  if (remainingJitter > 0) {
    await page.waitForTimeout(remainingJitter);
  }

  return page.evaluate(
    ({ scriptStr, data }) => {
      // eslint-disable-next-line no-new-func
      const fn = new Function(`return (${scriptStr})`)() as (
        d: RobloxSignupFormPayload
      ) => Promise<RobloxAutofillResult>;
      return fn(data);
    },
    { scriptStr: ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN, data: { ...payload, pxAlreadyWaited: true } }
  );
}

/**
 * Menghasilkan URL Bookmarklet 1-klik (`javascript:...`) untuk mode FIREFOX_MANUAL.
 * Tidak memakai protokol otomasi dan tidak memakai simulasi keyboard Windows.
 * Memanfaatkan header COOP `same-origin-allow-popups` Roblox + `postMessage` aman dari 127.0.0.1:4000.
 */
export function buildManualBookmarkletHref(bridgeBaseUrl = 'http://127.0.0.1:4000'): string {
  const cleanBase = bridgeBaseUrl.replace(/\/+$/, '');
  let baseOrigin = 'http://127.0.0.1:4000';
  try {
    baseOrigin = new URL(cleanBase).origin;
  } catch {
    // keep default
  }
  const allowedOrigins = Array.from(
    new Set([
      baseOrigin,
      'http://127.0.0.1:4000',
      'http://localhost:4000',
      'http://127.0.0.1:5173',
      'http://localhost:5173',
    ])
  );
  const code = `(function(){
if(!/(^|\\.)roblox\\.com$/i.test(location.hostname)){alert('Buka halaman CreateAccount Roblox terlebih dahulu.');return;}
var fill=${ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN};
var wid=window.sessionStorage.getItem('rage_worker_id')||'';
var allowed=${JSON.stringify(allowedOrigins)};
var onMsg=function(ev){
if(allowed.indexOf(ev.origin)===-1)return;
if(!ev.data||ev.data.type!=='RAGE_AUTOFILL'||!ev.data.payload)return;
window.removeEventListener('message',onMsg);
if(ev.data.payload.workerId){try{window.sessionStorage.setItem('rage_worker_id',String(ev.data.payload.workerId));}catch(_e){}}
fill(ev.data.payload);
};
window.addEventListener('message',onMsg);
var u='${cleanBase}/api/v1/registration/manual-autofill-bridge?origin='+encodeURIComponent(location.origin)+(wid?'&workerId='+encodeURIComponent(wid):'');
var w=window.open(u,'rage_af_bridge','width=360,height=200');
if(!w){alert('Izinkan popup untuk roblox.com agar Bookmarklet dapat mengambil data formulir dari RAGE.');}
})();`;
  return 'javascript:' + encodeURIComponent(code.replace(/\s*\r?\n\s*/g, ' '));
}

export const ROBLOX_STRIP_DECORATIVE_BG_CSS = [
  'html, body, #container-main, #rbx-body, #wrap { background-color: #111216 !important; background-image: none !important; }',
  'main, section, .content, .rollercoaster-background, .login-signup-background, .landing-base, [class*="rollercoaster"], [class*="signup-bg"], [class*="landing-bg"], [class*="signup-or-log-in"], [class*="background-image"], [class*="BackgroundImage"], [class*="landing-container"], [data-testid*="background"], [data-testid*="rollercoaster"], [style*="rbxcdn.com"] { background-image: none !important; }',
  '.rollercoaster-background::before, .rollercoaster-background::after, [class*="rollercoaster"]::before, [class*="rollercoaster"]::after, [class*="background"]::before, [class*="background"]::after, [class*="Background"]::before, [class*="Background"]::after { background-image: none !important; content: none !important; }',
  '.app-store-container, [class*="app-store"], [class*="store-badge"], [class*="device-badges"], [class*="roblox-on-your-device"], img[src*="images.rbxcdn.com"], img[src*="static.rbxcdn.com"], img[src*="tr.rbxcdn.com"] { display: none !important; }',
].join('\n');

export const RAGE_USERCONTENT_BG_MARKER = '/* RAGE_AUTO_STRIP_CREATEACCOUNT_BG */';

/**
 * Menghasilkan isi file `chrome/userContent.css` native Firefox/Camoufox sehingga gambar latar
 * kolase CreateAccount & badge App Store langsung dihilangkan oleh engine C++ Firefox sejak 0ms
 * (tidak perlu menunggu Violentmonkey/JS, 0-byte proxy, dan tidak menyentuh iframe CAPTCHA).
 */
export function buildFirefoxUserContentStripBgCss(): string {
  return [
    RAGE_USERCONTENT_BG_MARKER,
    '@-moz-document',
    '  url-prefix("https://www.roblox.com/CreateAccount"),',
    '  url-prefix("https://www.roblox.com/createaccount"),',
    '  url-prefix("https://web.roblox.com/CreateAccount"),',
    '  url-prefix("https://web.roblox.com/createaccount"),',
    '  regexp("https://(www|web)\\\\.roblox\\\\.com/[a-zA-Z-]{2,7}/[Cc]reate[Aa]ccount.*"),',
    '  regexp("https://(www|web)\\\\.roblox\\\\.com/([a-zA-Z-]{2,7}/?)?(\\\\?.*)?") {',
    ...ROBLOX_STRIP_DECORATIVE_BG_CSS.split('\n').map((line) => `  ${line}`),
    '}',
    '',
  ].join('\n');
}

/**
 * Skrip ringan `document_start` untuk menghilangkan gambar latar kolase game & badge App Store
 * di halaman `CreateAccount` Roblox agar browser tidak mengunduh background ~1 MB (hemat kuota proxy).
 * Hanya berjalan di top window CreateAccount; tidak menyentuh font, form, atau iframe CAPTCHA.
 */
export function buildStripDecorativeBgInitScript(): string {
  const cssJson = JSON.stringify(ROBLOX_STRIP_DECORATIVE_BG_CSS);
  return `(function(){
  try {
    if (window.top !== window.self) return;
    if (!/(?:^|\\.)roblox\\.com$/i.test(location.hostname)) return;
    if (!/createaccount|signup/i.test(location.pathname) && !/^\\/(?:[a-z]{2}(?:-[a-z]{2,4})?\\/?)?$/i.test(location.pathname)) return;
    var inject = function() {
      if (document.getElementById('rage-strip-bg-style')) return;
      var st = document.createElement('style');
      st.id = 'rage-strip-bg-style';
      st.textContent = ${cssJson};
      (document.head || document.documentElement).appendChild(st);
    };
    if (document.head || document.documentElement) inject();
    else document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (_e) {}
})();`;
}

/**
 * Menghasilkan Userscript (Tampermonkey / Violentmonkey) untuk pengisian otomatis 0-klik
 * di Firefox biasa (`FIREFOX_MANUAL`) tanpa otomasi WebDriver/Marionette.
 * Identifikasi multi-worker memakai cookie loopback `rage_worker_id` yang ditanam di profil
 * masing-masing worker (+ cache sessionStorage tab) tanpa mengubah URL roblox.com.
 */
export function buildManualUserscriptSource(
  bridgeBaseUrl = 'http://127.0.0.1:4000',
  options?: { stripDecorativeBg?: boolean }
): string {
  const cleanBase = bridgeBaseUrl.replace(/\/+$/, '');
  const stripDecorativeBg = options?.stripDecorativeBg ?? true;
  return `// ==UserScript==
// @name         RAGE - Roblox CreateAccount Autofill (0-Klik)
// @namespace    http://127.0.0.1:4000/
// @version      1.5.9
// @updateURL    ${cleanBase}/api/v1/registration/rage-autofill.user.js
// @downloadURL  ${cleanBase}/api/v1/registration/rage-autofill.user.js
// @description  Isi otomatis form CreateAccount Roblox per-worker (1x klik anti double-submit, 0-reflow modal/error watcher, sync mutasi username, toleran proxy lambat & multi-bahasa termasuk PT-BR /pt)
// @match        https://www.roblox.com/CreateAccount*
// @match        https://www.roblox.com/createaccount*
// @match        https://www.roblox.com/*/CreateAccount*
// @match        https://www.roblox.com/*/createaccount*
// @match        https://www.roblox.com/*
// @match        https://web.roblox.com/CreateAccount*
// @match        https://web.roblox.com/createaccount*
// @match        https://web.roblox.com/*/CreateAccount*
// @match        https://web.roblox.com/*/createaccount*
// @match        https://web.roblox.com/*
// @match        https://www.roblox.com/home*
// @match        https://www.roblox.com/*/home*
// @match        https://web.roblox.com/home*
// @match        https://web.roblox.com/*/home*
// @match        https://www.roblox.cn/*
// @match        https://roblox.cn/*
// @match        http://www.roblox.cn/*
// @match        http://roblox.cn/*
// @match        https://*.px-cdn.net/*
// @match        https://*.px-cloud.net/*
// @match        https://*.perimeterx.net/*
// @match        https://*.arkoselabs.com/*
// @match        https://*.funcaptcha.com/*
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @connect      localhost
// @run-at       document-start
// ==/UserScript==

(function() {
  'use strict';

  function isElementHiddenFast(el) {
    if (!el) return true;
    if (el.hidden) return true;
    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return true;
    if (el.classList && el.classList.contains('invisible')) return true;
    return false;
  }

  // Ambil textContent dari elemen kecil iframe sambil melewati <script>/<style>/<noscript> (0-reflow, anti false-positive JSON inline)
  function collectSafeTextNoScripts(node) {
    if (!node) return '';
    var out = '';
    try {
      var children = node.childNodes;
      if (!children || children.length === 0) {
        return typeof node.textContent === 'string' ? node.textContent : '';
      }
      for (var i = 0; i < children.length && i < 60; i++) {
        var ch = children[i];
        if (!ch) continue;
        if (ch.nodeType === 3) {
          if (ch.nodeValue) out += ch.nodeValue + ' ';
        } else if (ch.nodeType === 1) {
          var tag = (ch.tagName || '').toUpperCase();
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') continue;
          if (isElementHiddenFast(ch)) continue;
          if (typeof ch.textContent === 'string' && ch.textContent) {
            out += ch.textContent + '\\n';
          }
          if (ch.shadowRoot && typeof ch.shadowRoot.textContent === 'string') {
            out += ch.shadowRoot.textContent + '\\n';
          }
        }
      }
    } catch (_e) {}
    return out;
  }

  // Pembacaan teks ringan 0-reflow KHUSUS container modal/dialog (di top window TIDAK PERNAH membaca document.body.textContent mentah)
  function collectModalErrorText(root, isIframe) {
    if (!root) return '';
    var out = '';
    try {
      if (root.querySelectorAll) {
        var hosts = root.querySelectorAll('[role="dialog"], [aria-modal="true"], [id*="modal"], [class*="modal"], [id*="dialog"], [data-testid*="challenge"]');
        for (var i = 0; i < hosts.length && i < 20; i++) {
          var el = hosts[i];
          if (!el || isElementHiddenFast(el)) continue;
          if (typeof el.textContent === 'string' && el.textContent) {
            out += el.textContent + '\\n';
          }
          if (el.shadowRoot && typeof el.shadowRoot.textContent === 'string') {
            out += el.shadowRoot.textContent + '\\n';
          }
        }
      }
      if (isIframe && !out) {
        out = collectSafeTextNoScripts(root);
      }
    } catch (_e) {}
    return out;
  }

  function hasTryAgainModalErrorText(txt) {
    if (!txt) return false;
    var hasTryAgain = /please\\s+try\\s+again|tente\\s+novamente|inténtalo\\s+de\\s+nuevo|coba\\s+lagi/i.test(txt);
    if (!hasTryAgain) return false;
    return /reference\\s*id|id\\s+de\\s+referência|verify\\s+you['’]?re\\s+human|verifique\\s+(?:que|se)\\s+você\\s+é\\s+humano|hold\\s+the\\s+button|mantenha\\s+o\\s+botão\\s+pressionado|something\\s+went\\s+wrong|algo\\s+deu\\s+errado|terjadi\\s+kesalahan|whoops|verification\\s+failed|challenge\\s+failed|unable\\s+to\\s+verify/i.test(txt);
  }

  // Jika berjalan di dalam child iframe, pantau teks error "Please try again" secara ringan (0-reflow, 1500ms, maks 200 tick) lalu lapor ke window.top
  if (window.top && window.top !== window.self) {
    var frameTryAgainHits = 0;
    var frameReported = false;
    var frameTicks = 0;
    var frameWatch = setInterval(function() {
      frameTicks++;
      if (frameReported || frameTicks >= 200) {
        clearInterval(frameWatch);
        return;
      }
      var txt = collectModalErrorText(document.body, true);
      if (hasTryAgainModalErrorText(txt)) {
        frameTryAgainHits++;
        if (frameTryAgainHits >= 2) {
          frameReported = true;
          clearInterval(frameWatch);
          try {
            window.top.postMessage(
              { type: 'RAGE_TRY_AGAIN_ABORT', reason: 'Modal error: Please try again' },
              '*'
            );
          } catch (_e) {}
        }
      } else {
        frameTryAgainHits = 0;
      }
    }, 1500);
    return;
  }

  // Guard jalur halaman: karena @match mencakup https://www.roblox.com/* (untuk /pt, /es, /, dll.),
  // jalankan skrip HANYA pada halaman signup/CreateAccount, /home, atau redirect roblox.cn
  var curPath = location.pathname || '/';
  var isRobloxCnHost = /(?:^|\\.)roblox\\.cn$/i.test(location.hostname);
  var isHomePath = /(?:^|\\/)home(?:\\/|$)/i.test(curPath);
  var isSignupPath =
    /createaccount|signup/i.test(curPath) ||
    /^\\/(?:[a-z]{2}(?:-[a-z0-9]{2,6})?\\/?)?$/i.test(curPath);
  if (!isRobloxCnHost && !isHomePath && !isSignupPath) {
    return;
  }

  // Cegah eksekusi ganda: ekstensi bawaan RAGE (memiliki PINNED_WORKER_ID) selalu diprioritaskan
  // atas Violentmonkey agar race condition di 20+ worker tidak pernah membuat form kosong
  var isBuiltinAddon = typeof __RAGE_IS_BUILTIN_ADDON__ !== 'undefined' && __RAGE_IS_BUILTIN_ADDON__ === true;
  try {
    var rootEl = document.documentElement;
    if (rootEl && rootEl.dataset) {
      var prevBoot = rootEl.dataset.rageAutofillBooted;
      if (prevBoot === 'builtin' || prevBoot === '1') {
        if (!isBuiltinAddon || prevBoot === 'builtin') return;
      }
      if (prevBoot === 'userscript' && !isBuiltinAddon) return;
      rootEl.dataset.rageAutofillBooted = isBuiltinAddon ? 'builtin' : 'userscript';
    }
  } catch (_e) {}

  function yieldedToBuiltinAddon() {
    if (isBuiltinAddon) return false;
    try {
      return Boolean(document.documentElement && document.documentElement.dataset && document.documentElement.dataset.rageAutofillBooted === 'builtin');
    } catch (_e) {
      return false;
    }
  }

  // Hemat kuota proxy (HANYA aktif saat Mode Hemat Kuota Proxy ON):
  // hilangkan gambar latar kolase game & badge store di CreateAccount / landing signup sejak document_start
  var RAGE_STRIP_BG_ENABLED = ${stripDecorativeBg ? 'true' : 'false'};
  try {
    if (RAGE_STRIP_BG_ENABLED && isSignupPath && !isHomePath && !document.getElementById('rage-strip-bg-style')) {
      var bgStyle = document.createElement('style');
      bgStyle.id = 'rage-strip-bg-style';
      bgStyle.textContent = ${JSON.stringify(ROBLOX_STRIP_DECORATIVE_BG_CSS)};
      (document.head || document.documentElement).appendChild(bgStyle);
    }
  } catch (_e) {}

  function resolveWorkerId() {
    if (typeof __RAGE_PINNED_WORKER_ID__ !== 'undefined' && __RAGE_PINNED_WORKER_ID__) {
      return String(__RAGE_PINNED_WORKER_ID__);
    }
    try {
      return window.sessionStorage.getItem('rage_worker_id') || '';
    } catch (_e) {
      return '';
    }
  }

  var initialWorkerId = resolveWorkerId();
  var homeHalted = false;

  if (/(?:^|\\.)roblox\\.cn$/i.test(location.hostname)) {
    var cnWid = resolveWorkerId() || initialWorkerId;
    try {
      GM_xmlhttpRequest({
        method: 'POST',
        url: '${cleanBase}/api/v1/registration/manual-error-signal',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify({
          workerId: cnWid ? Number(cnWid) : 0,
          reason: 'IP China terdeteksi (redirect ke ' + location.hostname + location.pathname + ')'
        })
      });
    } catch (_e) {}
    try { window.stop(); } catch (_e) {}
    setTimeout(function() {
      try { window.location.replace('about:blank'); } catch (_e) {}
    }, 50);
    return;
  }

  var spaHomeWatch = null;

  function haltHomeAndSignal() {
    if (homeHalted) return;
    homeHalted = true;
    if (spaHomeWatch) {
      clearInterval(spaHomeWatch);
      spaHomeWatch = null;
    }
    var homeWid = resolveWorkerId() || initialWorkerId;
    try {
      GM_xmlhttpRequest({
        method: 'POST',
        url: '${cleanBase}/api/v1/registration/manual-home-signal',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify({ workerId: homeWid ? Number(homeWid) : 0, url: location.href })
      });
    } catch (_e) {}
    // Hemat kuota ekstrem: stop parsing /home & pindah ke about:blank dalam ~80ms agar apis.roblox.com (omni/home) tidak sempat tereksekusi
    try { window.stop(); } catch (_e) {}
    setTimeout(function() {
      try { window.stop(); } catch (_e) {}
      try { window.location.replace('about:blank'); } catch (_e) {}
    }, 80);
  }

  if (/\\/home/i.test(location.pathname)) {
    haltHomeAndSignal();
    return;
  }

  function checkSpaHome() {
    if (!homeHalted && /\\/home/i.test(location.pathname)) {
      haltHomeAndSignal();
    }
  }

  // Event-driven SPA hook + fallback ringan 500ms (hemat CPU saat 50+ tab terbuka)
  try {
    var origPushState = history.pushState;
    if (typeof origPushState === 'function') {
      history.pushState = function() {
        var r = origPushState.apply(this, arguments);
        checkSpaHome();
        return r;
      };
    }
    var origReplaceState = history.replaceState;
    if (typeof origReplaceState === 'function') {
      history.replaceState = function() {
        var r = origReplaceState.apply(this, arguments);
        checkSpaHome();
        return r;
      };
    }
    window.addEventListener('popstate', checkSpaHome);
  } catch (_e) {}

  spaHomeWatch = setInterval(checkSpaHome, 500);

  var fill = ${ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN};
  var started = false;
  var filledCandidateId = '';
  var fetchAttempt = 0;
  var fillRetryCount = 0;
  var MAX_FETCH_ATTEMPTS = 40;
  var errorWatcherStarted = false;
  var modalAbortSignalSent = false;

  function sendManualErrorAbort(workerIdForErr, reason) {
    if (modalAbortSignalSent || homeHalted || /\\/home/i.test(location.pathname)) return;
    modalAbortSignalSent = true;
    var wid = workerIdForErr || resolveWorkerId() || initialWorkerId;
    try {
      GM_xmlhttpRequest({
        method: 'POST',
        url: '${cleanBase}/api/v1/registration/manual-error-signal',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify({
          workerId: wid ? Number(wid) : 0,
          reason: reason || 'Please try again — tutup browser & ganti proxy'
        })
      });
    } catch (_e) {}
  }

  function reportMutatedUsernameToServer(workerIdForMut, candidateIdForMut, nextUsername) {
    if (!nextUsername) return;
    var wid = workerIdForMut || resolveWorkerId() || initialWorkerId;
    try {
      GM_xmlhttpRequest({
        method: 'POST',
        url: '${cleanBase}/api/v1/registration/manual-username-update',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify({
          workerId: wid ? Number(wid) : 0,
          candidateId: candidateIdForMut || '',
          username: String(nextUsername)
        })
      });
    } catch (_e) {}
  }

  // Dengarkan laporan read-only dari child iframe terpercaya bila muncul "Please try again" + "Reference ID"
  var trustedIframeOriginRe = /^https:\\/\\/(?:[a-z0-9-]+\\.)*(?:roblox\\.com|arkoselabs\\.com|funcaptcha\\.com|px-cloud\\.net|px-cdn\\.net|perimeterx\\.net)$/i;
  window.addEventListener('message', function(ev) {
    if (!ev || !ev.data || ev.data.type !== 'RAGE_TRY_AGAIN_ABORT') return;
    if (ev.origin && !trustedIframeOriginRe.test(ev.origin)) return;
    sendManualErrorAbort('', ev.data.reason || 'Modal verifikasi: Please try again');
  });

  // Pantau modal di halaman CreateAccount secara ringan (0-reflow, khusus container modal, tiap 1.5s, maks 200 tick)
  var modalTryAgainHits = 0;
  var modalWatchTicks = 0;
  var modalTryAgainWatch = setInterval(function() {
    modalWatchTicks++;
    if (modalAbortSignalSent || homeHalted || /\\/home/i.test(location.pathname) || modalWatchTicks >= 200) {
      clearInterval(modalTryAgainWatch);
      return;
    }
    var txt = collectModalErrorText(document.body, false);
    if (hasTryAgainModalErrorText(txt)) {
      modalTryAgainHits++;
      if (modalTryAgainHits >= 2) {
        clearInterval(modalTryAgainWatch);
        sendManualErrorAbort('', 'Modal error: Please try again (Reference ID)');
      }
    } else {
      modalTryAgainHits = 0;
    }
  }, 1500);

  function startStep2ErrorWatcher(workerIdForErr) {
    if (errorWatcherStarted) return;
    errorWatcherStarted = true;
    var retriedOnce = false;
    var retryAtMs = 0;
    var watchTicks = 0;
    var errSignalSent = false;
    var fatalErrRegex = /sorry!\\s*an unknown error occurred|an unknown error occurred\\.?\\s*please try again later|too many attempts\\.?\\s*please try again|something went wrong\\.?\\s*please try again|terjadi kesalahan tidak diketahui|ขออภัย!?\\s*เกิดข้อผิดพลาด|ลองอีกครั้งในภายหลัง|ocorreu um erro desconhecido|tente novamente mais tarde|muitas tentativas|algo deu errado\\.?\\s*tente novamente|desculpe!?\\s*ocorreu um erro|ocurrió un error desconocido|demasiados intentos|une erreur inconnue s'est produite|ein unbekannter fehler ist aufgetreten|đã xảy ra lỗi không xác định|不明なエラーが発生しました|알 수 없는 오류가 발생했습니다/i;

    var errWatch = setInterval(function() {
      watchTicks++;
      if (errSignalSent || homeHalted || /\\/home/i.test(location.pathname) || watchTicks >= 160) {
        clearInterval(errWatch);
        return;
      }

      var hasCaptcha = Boolean(document.querySelector('iframe[src*="arkose"], iframe[src*="funcaptcha"]'));
      if (hasCaptcha) return;

      // 0-reflow: baca textContent khusus panel Step 2 atau elemen alert (tidak menyentuh document.body.innerText)
      var panel2 = document.querySelector('[data-testid="signup-v2-add-auth-method-panel"]');
      var alertEl = document.querySelector('[role="alert"], #signup-error-message, .text-error');
      var txt = ((panel2 && typeof panel2.textContent === 'string' ? panel2.textContent : '') + '\\n' +
        (alertEl && typeof alertEl.textContent === 'string' ? alertEl.textContent : ''));
      if (!fatalErrRegex.test(txt)) return;

      if (!retriedOnce) {
        retriedOnce = true;
        retryAtMs = Date.now() + 1800;
        setTimeout(function() {
          if (errSignalSent || homeHalted || /\\/home/i.test(location.pathname)) return;
          if (document.querySelector('iframe[src*="arkose"], iframe[src*="funcaptcha"]')) return;
          var apBtn = document.querySelector('button[aria-label="Add password"], button[aria-label="Adicionar senha"], button[aria-label="Adicionar uma senha"], form[data-testid="add-auth-method-page"] button[type="submit"], [data-testid="password-auth-method"] button[type="submit"], #signup-button');
          if (apBtn && !apBtn.disabled) {
            try { apBtn.click(); } catch (_e) {}
          }
        }, 1800);
        return;
      }

      if (Date.now() - retryAtMs >= 3500) {
        errSignalSent = true;
        clearInterval(errWatch);
        var wid = workerIdForErr || resolveWorkerId() || initialWorkerId;
        try {
          GM_xmlhttpRequest({
            method: 'POST',
            url: '${cleanBase}/api/v1/registration/manual-error-signal',
            headers: { 'Content-Type': 'application/json' },
            data: JSON.stringify({
              workerId: wid ? Number(wid) : 0,
              reason: 'Roblox Step 2: Sorry! An unknown error occurred. Please try again later.'
            })
          });
        } catch (_e) {}
      }
    }, 750);
  }

  function fetchAndFill() {
    if (started || homeHalted || yieldedToBuiltinAddon() || fetchAttempt >= MAX_FETCH_ATTEMPTS) return;
    fetchAttempt++;
    var activeWid = resolveWorkerId() || initialWorkerId;
    var q = activeWid
      ? ('?workerId=' + encodeURIComponent(activeWid) + '&v=1.5.9')
      : '?v=1.5.9';
    var settled = false;
    var scheduleRetry = function(delayMs) {
      if (settled) return;
      settled = true;
      clearTimeout(reqWatchdog);
      if (!started && !homeHalted && !yieldedToBuiltinAddon() && fetchAttempt < MAX_FETCH_ATTEMPTS) {
        setTimeout(fetchAndFill, delayMs);
      }
    };
    var reqWatchdog = setTimeout(function() {
      scheduleRetry(900);
    }, 6000);
    GM_xmlhttpRequest({
      method: 'GET',
      url: '${cleanBase}/api/v1/registration/manual-autofill-json' + q,
      headers: { 'Cache-Control': 'no-store' },
      onload: function(resp) {
        if (settled) return;
        settled = true;
        clearTimeout(reqWatchdog);
        if (started || homeHalted || yieldedToBuiltinAddon()) return;
        try {
          if (resp && typeof resp.status === 'number' && resp.status >= 400) {
            if (fetchAttempt < MAX_FETCH_ATTEMPTS) setTimeout(fetchAndFill, 1000);
            return;
          }
          var parsed = JSON.parse((resp && resp.responseText) || '{}');
          var t = parsed && parsed.data;
          if (!t || !t.username || !t.password) {
            if (!started && fetchAttempt < MAX_FETCH_ATTEMPTS) setTimeout(fetchAndFill, 900);
            return;
          }
          if (activeWid && t.workerId && String(t.workerId) !== String(activeWid)) {
            if (!started && fetchAttempt < MAX_FETCH_ATTEMPTS) setTimeout(fetchAndFill, 900);
            return;
          }
          if (t.proxyDataSaver === false) {
            try {
              var oldBgStyle = document.getElementById('rage-strip-bg-style');
              if (oldBgStyle && oldBgStyle.parentNode) {
                oldBgStyle.parentNode.removeChild(oldBgStyle);
              }
            } catch (_e) {}
          }
          if (filledCandidateId && filledCandidateId === t.candidateId) return;

          var uEl = document.querySelector('#signup-username, input[name="signupUsername"]');
          if (!uEl) {
            if (!started && fetchAttempt < MAX_FETCH_ATTEMPTS) setTimeout(fetchAndFill, 600);
            return;
          }
          if (uEl.value.trim().length > 0 && fillRetryCount === 0) return;

          started = true;
          filledCandidateId = t.candidateId || '';
          if (t.workerId) {
            try { window.sessionStorage.setItem('rage_worker_id', String(t.workerId)); } catch (_e) {}
          }
          var fillInput = {
            birthMonth: t.birthMonth,
            birthDay: t.birthDay,
            birthYear: t.birthYear,
            username: t.username,
            gender: t.gender,
            password: t.password,
            pxAlreadyWaited: true,
            onUsernameMutated: function(nextName) {
              reportMutatedUsernameToServer(t.workerId, t.candidateId, nextName);
            }
          };
          var p = fill(fillInput);
          if (p && typeof p.then === 'function') {
            p.then(function(res) {
              if (res && res.finalUsername && res.finalUsername !== t.username) {
                reportMutatedUsernameToServer(t.workerId, t.candidateId, res.finalUsername);
              }
              // Jika pengisian gagal karena React hydration terlambat / DOM berubah pada beban 20+ worker, ulangi otomatis
              if (
                (!res || (!res.ok && !res.submitClicked)) &&
                !homeHalted &&
                !yieldedToBuiltinAddon() &&
                fillRetryCount < 3 &&
                document.querySelector('#signup-username, input[name="signupUsername"]')
              ) {
                fillRetryCount++;
                started = false;
                filledCandidateId = '';
                setTimeout(fetchAndFill, 1400);
                return;
              }
              startStep2ErrorWatcher(t.workerId);
            });
          } else {
            startStep2ErrorWatcher(t.workerId);
          }
        } catch (_e) {
          if (!started && fetchAttempt < MAX_FETCH_ATTEMPTS) setTimeout(fetchAndFill, 900);
        }
      },
      onerror: function() {
        scheduleRetry(900);
      }
    });
  }

  var tries = 0;
  var domReadyAt = 0;
  var minPx3JitterMs = 1500 + Math.floor(Math.random() * 950);
  var maxPx3WaitMs = 4500 + Math.floor(Math.random() * 750);
  var waitTimer = setInterval(function() {
    if (homeHalted || yieldedToBuiltinAddon()) {
      clearInterval(waitTimer);
      return;
    }
    tries++;
    var uReady = Boolean(document.querySelector('#signup-username, input[name="signupUsername"]'));
    var selReady = Array.from(document.querySelectorAll('select')).some(function(s) { return s.options.length >= 12; });
    var layoutBtnReady = Boolean(
      document.querySelector('button[aria-label="Continue"], button[aria-label="Continuar"], form[data-testid="signup-form-v2"] button[type="submit"]') ||
      (document.querySelector('#signup-password, input[name="signupPassword"]') &&
       document.querySelector('#signup-button, button[type="submit"]'))
    );
    if (uReady && selReady) {
      if (!domReadyAt) domReadyAt = Date.now();
      var elapsed = Date.now() - domReadyAt;
      var hasPx3 = /(?:^|;\\s*)_px3=/.test(document.cookie || '');
      if (((hasPx3 && elapsed >= minPx3JitterMs) || elapsed >= maxPx3WaitMs) && (layoutBtnReady || elapsed >= 6500)) {
        clearInterval(waitTimer);
        fetchAndFill();
        return;
      }
    }
    if (tries >= 200) {
      clearInterval(waitTimer);
      sendManualErrorAbort('', 'Halaman CreateAccount gagal dimuat (>60d) — tutup browser & ganti proxy');
    }
  }, 300);
})();
`;
}

/**
 * Merender halaman HTML jembatan popup untuk mengirim payload kandidat aktif ke window.opener (Roblox)
 * secara lokal via postMessage lalu menutup diri.
 */
export function renderManualAutofillBridgeHtml(params: {
  targetOrigin: string;
  activeTargets: Array<RobloxSignupFormPayload & { workerId: number; candidateId: string }>;
}): string {
  const safeOrigin =
    params.targetOrigin === 'https://web.roblox.com'
      ? 'https://web.roblox.com'
      : 'https://www.roblox.com';

  if (params.activeTargets.length === 0) {
    return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>RAGE Autofill</title></head>
<body style="font-family:monospace;background:#09090b;color:#f4f4f5;padding:16px;">
  <div style="font-weight:bold;margin-bottom:8px;">RAGE // Tidak Ada Worker Aktif</div>
  <div style="font-size:12px;color:#a1a1aa;">Mulai sesi di dashboard RAGE terlebih dahulu, lalu klik bookmarklet ini di halaman CreateAccount Roblox.</div>
</body></html>`;
  }

  // Serialisasi aman (escape '<' agar tidak memicu penutupan tag script)
  const serializedTargets = JSON.stringify(params.activeTargets).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>RAGE Autofill Bridge</title></head>
<body style="font-family:monospace;background:#09090b;color:#f4f4f5;padding:16px;">
  <div id="status" style="font-size:12px;">Mengirim data ke formulir Roblox...</div>
  <div id="picker" style="margin-top:10px;"></div>
  <script>
    (function(){
      var targets = ${serializedTargets};
      var origin = ${JSON.stringify(safeOrigin)};
      function sendTarget(t) {
        if (!window.opener) {
          document.getElementById('status').textContent = 'Koneksi window pembuka terputus. Jalankan lewat tombol bookmark di tab CreateAccount Roblox.';
          return;
        }
        window.opener.postMessage({
          type: 'RAGE_AUTOFILL',
          payload: {
            workerId: t.workerId,
            birthMonth: t.birthMonth,
            birthDay: t.birthDay,
            birthYear: t.birthYear,
            username: t.username,
            gender: t.gender,
            password: t.password
          }
        }, origin);
        document.getElementById('status').textContent = 'Terkirim (' + t.username + '). Menutup...';
        setTimeout(function(){ window.close(); }, 150);
      }
      if (targets.length === 1) {
        sendTarget(targets[0]);
      } else {
        document.getElementById('status').textContent = 'Pilih worker target untuk diisi:';
        var box = document.getElementById('picker');
        targets.forEach(function(t) {
          var btn = document.createElement('button');
          btn.textContent = 'Worker #' + t.workerId + ' (' + t.username + ')';
          btn.style.cssText = 'display:block;width:100%;margin-bottom:6px;padding:8px;background:#10b981;color:#09090b;border:none;font-family:monospace;font-weight:bold;cursor:pointer;';
          btn.onclick = function(){ sendTarget(t); };
          box.appendChild(btn);
        });
      }
    })();
  </script>
</body></html>`;
}
