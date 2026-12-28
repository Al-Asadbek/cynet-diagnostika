/* Telegram administratori uchun Mini App ichidagi admin sahifa.
   app.js faqat server admin ekanini tasdiqlagandan keyin yuklaydi. Har bir so'rov
   X-Tg-Init (Telegram imzolagan initData) bilan ketadi, ruxsatni server tekshiradi. */
(function(){
  'use strict';
  var BASE, INIT, TG, resize, onClose;
  var root, body, titleEl, stack = [];

  // ---------- yordamchilar ----------
  function el(tag, attrs, kids){
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function(k){
      var v = attrs[k];
      if (k === 'on') Object.keys(v).forEach(function(e){ n.addEventListener(e, v[e]); });
      else if (k === 'class') n.className = v;
      else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : v);
    });
    [].concat(kids === undefined ? [] : kids).forEach(function(c){
      if (c === null || c === undefined || c === false || c === '') return;
      n.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    });
    return n;
  }
  function add(){ for (var i = 0; i < arguments.length; i++) if (arguments[i]) body.appendChild(arguments[i]); }
  function empty(text){ return el('div', { class:'ad-empty' }, text); }
  function head(text){ return el('div', { class:'ad-head' }, text); }
  function note(text){ return el('div', { class:'ad-note' }, text); }
  function money(n){ return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function val(v){
    if (v === true) return 'ha';
    if (v === false) return "yo'q";
    if (v === null || v === undefined) return '';
    if (Array.isArray(v)) return v.map(val).filter(Boolean).join(', ');
    if (typeof v === 'object') return Object.keys(v).map(function(k){ return k + ': ' + val(v[k]); }).join('; ');
    return String(v);
  }
  function toast(text){
    var t = el('div', { class:'ad-toast' }, text);
    root.appendChild(t);
    setTimeout(function(){ t.remove(); }, 2600);
  }
  function ask(text){
    return new Promise(function(done){
      if (TG && TG.showConfirm) { try { TG.showConfirm(text, function(ok){ done(!!ok); }); return; } catch (e) {} }
      done(window.confirm(text));
    });
  }

  function req(method, path, data){
    return fetch(BASE + path, {
      method: method, cache: 'no-store',
      headers: method === 'GET' ? { 'X-Tg-Init': INIT } : { 'X-Tg-Init': INIT, 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(data || {})
    }).then(function(r){
      if (/^image\//.test(r.headers.get('Content-Type') || '')) return r.blob();
      return r.json().then(function(d){
        if (!r.ok || d.ok === false) throw new Error(d.error || ('Xato ' + r.status));
        return d;
      });
    }, function(){ throw new Error("Server bilan aloqa yo'q"); });
  }
  function get(path){ return req('GET', path); }
  function post(path, data){ return req('POST', path, data); }
  function qs(o){
    var parts = Object.keys(o).filter(function(k){ return o[k] !== '' && o[k] !== undefined && o[k] !== null; })
      .map(function(k){ return k + '=' + encodeURIComponent(o[k]); });
    return parts.length ? '?' + parts.join('&') : '';
  }

  function btn(label, fn, kind){
    var b = el('button', { type:'button', class:'ad-btn' + (kind ? ' ' + kind : '') }, label);
    b.addEventListener('click', function(){
      b.disabled = true;
      var res;
      try { res = fn(b); } catch (e) { res = Promise.reject(e); }
      Promise.resolve(res).catch(function(e){ toast('⚠️ ' + e.message); }).then(function(){ b.disabled = false; });
    });
    return b;
  }
  // Tasdiqlash so'rab, so'rov yuboradi va sahifani yangilaydi.
  function act(label, path, data, kind, confirmText, after){
    return btn(label, function(){
      return ask(confirmText || (label + '?')).then(function(ok){
        if (!ok) return;
        return post(path, typeof data === 'function' ? data() : data).then(function(d){
          toast('✅ Bajarildi');
          if (after) after(d); else reload();
        });
      });
    }, kind);
  }
  function row(btns){ return el('div', { class:'ad-row' }, btns); }

  // [[kalit, nom], ...] bo'yicha "nom: qiymat" qatorlari; nom berilmasa — hamma maydon.
  function kv(obj, map){
    var keys = map || Object.keys(obj || {}).filter(function(k){ return typeof obj[k] !== 'object' || obj[k] === null; }).map(function(k){ return [k, k]; });
    var box = el('div', { class:'ad-kv' });
    keys.forEach(function(m){
      var v = typeof m[0] === 'function' ? m[0](obj) : obj[m[0]];
      v = val(v);
      if (v !== '') box.appendChild(el('div', {}, [el('span', {}, m[1]), el('b', {}, v)]));
    });
    return box;
  }
  function card(title, obj, map, btns){
    return el('div', { class:'ad-card' }, [title ? el('div', { class:'ad-title' }, title) : null,
      obj ? kv(obj, map) : null, btns && btns.length ? row(btns) : null]);
  }

  // Qidiruv, sahifalash va CSV bilan ro'yxat.
  function list(o){
    var wrap = el('div'), shown = 30, q = '';
    var cards = el('div');
    function filtered(){
      return o.items.filter(function(it){ return !q || val(it).toLowerCase().indexOf(q) > -1; });
    }
    function draw(){
      var items = filtered();
      cards.textContent = '';
      if (!items.length) cards.appendChild(empty(o.empty || "Yozuv yo'q"));
      items.slice(0, shown).forEach(function(it){
        cards.appendChild(card(o.title ? o.title(it) : '', it, o.map, o.actions ? o.actions(it).filter(Boolean) : null));
      });
      if (items.length > shown) cards.appendChild(btn("Yana ko'rsatish (" + (items.length - shown) + ')', function(){ shown += 30; draw(); }, 'ghost wide'));
    }
    if (o.items.length > 5) {
      var s = el('input', { class:'ad-input', placeholder:'🔎 Qidirish' });
      s.addEventListener('input', function(){ q = s.value.trim().toLowerCase(); shown = 30; draw(); });
      wrap.appendChild(s);
    }
    wrap.appendChild(el('div', { class:'ad-note' }, 'Jami: ' + o.items.length));
    if (o.csv && o.items.length) wrap.appendChild(btn('📤 CSV faylni chatga yuborish', function(){
      var cols = o.map || Object.keys(o.items[0]).map(function(k){ return [k, k]; });
      return post('/api/admin/send_csv', { name:o.csv, header:cols.map(function(c){ return c[1]; }),
        rows:filtered().map(function(it){ return cols.map(function(c){ return val(typeof c[0] === 'function' ? c[0](it) : it[c[0]]); }); }) })
        .then(function(){ toast('✅ Fayl bot chatiga yuborildi'); });
    }, 'ghost wide'));
    wrap.appendChild(cards);
    draw();
    return wrap;
  }

  function chips(options, current, pick){
    return el('div', { class:'ad-chips' }, options.map(function(o){
      var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
      return el('button', { type:'button', class:'ad-chip' + (v === current ? ' on' : ''), on:{ click:function(){ pick(v); } } }, l);
    }));
  }

  function readFile(file){
    return new Promise(function(ok, fail){
      var r = new FileReader();
      r.onload = function(){ ok(String(r.result).split(',')[1] || ''); };
      r.onerror = function(){ fail(new Error("Faylni o'qib bo'lmadi")); };
      r.readAsDataURL(file);
    });
  }

  // fields: [kalit, nom, tur, variantlar]. tur: text|area|number|bool|select|checks|image|file|password
  function form(fields, init, submit, label){
    var box = el('div', { class:'ad-card' }), getters = [], start = {};
    fields.forEach(function(f){
      var k = f[0], type = f[2] || 'text', opts = f[3] || [], cur = init && init[k] !== undefined && init[k] !== null ? init[k] : '';
      var lab = el('label', { class:'ad-lbl' }, f[1]), input, get_;
      if (type === 'bool') {
        input = el('input', { type:'checkbox' }); input.checked = !!cur && cur !== '0' && cur !== 'false';
        lab.className += ' inline'; get_ = function(){ return input.checked; };
      } else if (type === 'select') {
        input = el('select', { class:'ad-input' }, opts.map(function(o){
          var v = Array.isArray(o) ? o[0] : o;
          return el('option', { value:v }, Array.isArray(o) ? o[1] : o);
        }));
        if (cur !== '') input.value = String(cur);
        get_ = function(){ return input.value; };
      } else if (type === 'checks') {
        var set = Array.isArray(cur) ? cur : String(cur).split(',').map(function(x){ return x.trim(); });
        input = el('div', { class:'ad-checks' }, opts.map(function(o){
          var v = Array.isArray(o) ? o[0] : o;
          var c = el('input', { type:'checkbox', value:v }); c.checked = set.indexOf(v) > -1;
          return el('label', {}, [c, Array.isArray(o) ? o[1] : o]);
        }));
        get_ = function(){ return [].slice.call(input.querySelectorAll('input:checked')).map(function(c){ return c.value; }); };
      } else if (type === 'image' || type === 'file') {
        input = el('input', { type:'file', class:'ad-input', accept: type === 'image' ? 'image/*' : null });
        get_ = function(){
          var file = input.files && input.files[0];
          if (!file) return Promise.resolve(undefined);
          if (type === 'image') return resize(file).then(function(u){ return u.split(',')[1]; });
          if (file.size > 20 * 1024 * 1024) return Promise.reject(new Error("Fayl 20 MB dan katta. Uni bot orqali yuklang."));
          return readFile(file).then(function(b64){ return { b64:b64, name:file.name }; });
        };
      } else if (type === 'area') {
        input = el('textarea', { class:'ad-input', rows:'4' }); input.value = val(cur);
        get_ = function(){ return input.value; };
      } else {
        input = el('input', { class:'ad-input', type: type === 'password' ? 'password' : 'text', inputmode: type === 'number' ? 'numeric' : null });
        input.value = val(cur); get_ = function(){ return input.value.trim(); };
      }
      lab.appendChild(input); box.appendChild(lab);
      if (type !== 'image' && type !== 'file') start[k] = JSON.stringify(get_());
      getters.push([k, type, get_]);
    });
    box.appendChild(btn(label || '💾 Saqlash', function(){
      return Promise.all(getters.map(function(g){ return g[2](); })).then(function(values){
        var all = {}, changed = {};
        getters.forEach(function(g, i){
          var k = g[0], v = values[i];
          if (v === undefined) return;
          if (g[1] === 'file') { all.file_b64 = changed.file_b64 = v.b64; all.file_name = changed.file_name = v.name; return; }
          all[k] = v;
          if (g[1] === 'image' || start[k] !== JSON.stringify(v)) changed[k] = v;
        });
        return submit(all, changed);
      });
    }, 'wide'));
    return box;
  }
  function save(path, data){
    return post(path, data).then(function(){ toast('✅ Saqlandi'); back(); });
  }
  function formPage(title, fields, init, submit, label){
    go(title, function(){ add(form(fields, init, submit, label)); });
  }

  function photo(path, label){
    return btn(label, function(b){
      return req('GET', path).then(function(blob){
        b.replaceWith(el('img', { class:'ad-img', src:URL.createObjectURL(blob), alt:'' }));
      });
    }, 'ghost');
  }

  // ---------- sahifalar orasida yurish ----------
  function go(title, render){ stack.push({ title:title, render:render, state:{} }); reload(); body.parentNode.scrollTop = 0; }
  function back(){
    if (stack.length <= 1) return close();
    stack.pop(); reload();
  }
  function reload(){
    var view = stack[stack.length - 1];
    titleEl.textContent = view.title;
    var fresh = el('div', { class:'ad-body' });
    body.replaceWith(fresh); body = fresh;
    var mine = fresh, wait = empty('⏳ Yuklanmoqda…');
    mine.appendChild(wait);
    // render() ma'lumot kelgach chizadi; boshqa sahifaga o'tilgan bo'lsa — tashlab yuboriladi.
    var done = function(){ wait.remove(); };
    var res = view.render(view.state, function(){ return body === mine; });
    if (res && res.then) res.then(done, function(e){ done(); if (body === mine) add(empty('⚠️ ' + e.message)); });
    else done();
  }
  // GET qilib, sahifa hali ochiq bo'lsa chizadi.
  function load(path, alive, draw){ return get(path).then(function(d){ if (alive()) draw(d); }); }
  function tabbed(state, key, options, draw){
    state[key] = state[key] === undefined ? options[0][0] : state[key];
    add(chips(options, state[key], function(v){ state[key] = v; reload(); }));
    return draw(state[key]);
  }

  // ---------- umumiy ma'lumotnomalar ----------
  var STATUS = [['pending','Kutilmoqda'],['active','Faol'],['blocked','Bloklangan'],['rejected','Rad etilgan']];
  var CATS = [['tv','Televizor'],['kond','Konditsioner'],['xolod','Xolodilnik'],['kir','Kir mashinasi'],['suv','Suv isitgich'],['komp','Kompyuter'],['dux','Duxovka'],['mikro','Mikroto\'lqin'],['piles','Changyutgich'],['dazmol','Dazmol'],['vent','Ventilyator'],['stab','Stabilizator'],['ups','UPS'],['printer','Printer']];
  var MASTER_MAP = [['tg_id','Telegram ID'],['username','Username'],['telefon','Telefon'],['viloyat','Viloyat'],['tuman','Tuman'],['xizmatlar','Xizmatlar'],['status','Holat'],['paid_until','Obuna'],['reklama_until','TOP'],['avg_rating','Reyting'],['rating_count','Sharhlar']];

  // ================= USTALAR =================
  function masters(state, alive){
    add(btn("➕ Yangi usta qo'shish", function(){
      formPage('Yangi usta', [['tg_id','Telegram ID','number'],['ism','F.I.Sh.'],['telefon','Telefon'],['username','Username'],
        ['status','Holat','select',STATUS],['photo_b64','Rasm','image'],['notify','Ustaga xabar berilsin','bool']],
        { status:'active', notify:true }, function(all){ return save('/api/ustolar/create', all); });
    }, 'wide'));
    return tabbed(state, 'status', [['pending','Kutilmoqda'],['active','Faol'],['blocked','Blok'],['rejected','Rad'],['barchasi','Barchasi']], function(st){
      return load('/api/masters' + qs({ status:st }), alive, function(d){
        add(list({ items:d.items, csv:'ustalar', map:MASTER_MAP, title:function(m){ return (m.ism || m.tg_id) + (m.is_premium ? ' ⭐' : ''); },
          actions:function(m){
            var u = '/api/masters/' + m.tg_id;
            return [
              m.status === 'pending' ? act('✅ Tasdiqlash', u + '/approve', {}, 'ok') : null,
              m.status === 'pending' ? act('❌ Rad etish', u + '/reject', {}, 'bad') : null,
              btn('Batafsil', function(){ go(m.ism || String(m.tg_id), master(m)); }, 'ghost')
            ];
          } }));
      });
    });
  }
  function master(m){
    var u = '/api/masters/' + m.tg_id;
    return function(state, alive){
      return load('/api/ustolar/' + m.tg_id, alive, function(d){
        var x = d.master || {}, s = d.summary || {};
        add(card('Anketa', x, MASTER_MAP.concat([['yil',"Tug'ilgan yil"],['bio','Haqida'],['tajriba_yil','Tajriba (yil)'],['moljal',"Mo'ljal"],['kafolat_kun','Kafolat (kun)'],['pasport_seria','Pasport'],['shartnoma_status','Shartnoma'],['created_at',"Qo'shilgan"]])));
        add(card('Faoliyati', s, [['jobs_total','Buyurtmalar'],['jobs_done','Bajarilgan'],['jobs_confirmed','Tasdiqlangan'],['jobs_problem','Muammoli'],['jobs_active','Jarayonda'],['market_count','Market xaridlari'],['market_sum','Market summasi'],['paid_sum',"To'lovlari"],['last_job','Oxirgi ish']]));
        add(row([photo(u + '/photo', '🖼 Profil rasmi'),
          btn('🪪 Yuz suratlari', function(b){
            return get(u + '/profile').then(function(p){
              var faces = p.faces || p.face_photos || [];
              if (!faces.length) return toast("Surat yo'q");
              b.replaceWith(row(faces.map(function(f, i){ return photo(u + '/face/' + (typeof f === 'object' ? (f.id || f.idx) : f), 'Surat ' + (i + 1)); })));
            });
          }, 'ghost')]));
        add(head('Amallar'), row([
          x.status === 'blocked' ? act('♻️ Blokdan chiqarish', u + '/unblock', {}, 'ok') : btn('🚫 Bloklash', function(){
            formPage('Bloklash', [['sabab','Sabab (ustaga yuboriladi)','area']], {}, function(all){ return save(u + '/block', all); }, '🚫 Bloklash');
          }, 'bad'),
          x.status !== 'active' ? act('✅ Tasdiqlash', u + '/approve', {}, 'ok') : null,
          x.status !== 'rejected' ? act('❌ Rad etish', u + '/reject', {}, 'bad') : null,
          btn("💳 Obuna to'landi", function(){ paid(u + '/mark_paid', "Obuna to'lovi"); }, 'ghost'),
          btn("⭐ TOP to'landi", function(){ paid(u + '/mark_reklama_paid', "TOP to'lovi"); }, 'ghost'),
          act('📄 Shartnoma yaratish', u + '/contract', {}, 'ghost'),
          btn('✏️ Tahrirlash', function(){
            formPage('Tahrirlash', [['ism','F.I.Sh.'],['telefon','Telefon'],['username','Username'],['yil',"Tug'ilgan yil"],['viloyat','Viloyat'],['tuman','Tuman'],['xizmatlar','Xizmatlar (vergul bilan)'],['status','Holat','select',STATUS],['bio','Haqida','area'],['tajriba_yil','Tajriba (yil)','number'],['kafolat_kun','Kafolat (kun)','number'],['paid_until','Obuna (KK.OO.YYYY)'],['reklama_until','TOP (KK.OO.YYYY)'],['photo_b64','Yangi rasm','image']], x,
              function(all, changed){ return save('/api/ustolar/' + m.tg_id + '/update', changed); });
          }, 'ghost'),
          act("🗑 O'chirish", '/api/ustolar/' + m.tg_id + '/delete', {}, 'bad', (x.ism || m.tg_id) + " butunlay o'chirilsinmi?", back)
        ]));
        add(head('Xabar yuborish'), form([['text','Matn','area'],['photo_b64','Rasm','image']], {}, function(all){
          return post('/api/ustolar/' + m.tg_id + '/message', all).then(function(){ toast('✅ Yuborildi'); reload(); });
        }, '✉️ Yuborish'));
        add(btn('Yuborilgan xabarlar tarixi', function(){
          go('Xabarlar', function(st, ok){ return load('/api/ustolar/' + m.tg_id + '/messages', ok, function(r){ add(list({ items:r.items })); }); });
        }, 'ghost wide'));
        ['jobs','reviews','complaints','payments'].forEach(function(k){
          if (d[k] && d[k].length) add(head({ jobs:'Buyurtmalari', reviews:'Sharhlar', complaints:'Shikoyatlar', payments:"To'lovlar" }[k]), list({ items:d[k] }));
        });
      });
    };
  }
  function paid(path, title){
    formPage(title, [['amount',"Summa (bo'sh — sozlamadagi narx)",'number']], {}, function(all){
      return save(path, all.amount ? { amount:all.amount } : {});
    }, "✅ To'landi deb belgilash");
  }

  // ================= BUYURTMALAR =================
  var ORDER_ST = [['yangi','Yangi'],['olindi','Olingan'],['bajarildi','Bajarildi'],['tasdiqlandi','Tasdiqlandi'],['bajarilmadi','Bajarilmadi'],['muammo','Muammo'],['bekor','Bekor']];
  var ORDER_MAP = [['id','ID'],['created_at','Sana'],['ism','Mijoz'],['telefon','Telefon'],['viloyat','Viloyat'],['tuman','Tuman'],['manzil','Manzil'],['xizmat','Xizmat'],['muammo','Muammo'],['status','Holat'],['claimed_by_ism','Usta'],['claimed_by_telefon','Usta tel.'],['sent_count','Yuborilgan ustalar'],['baho','Baho'],['izoh','Izoh']];
  function orders(state, alive){
    return tabbed(state, 'status', [['barchasi','Barchasi']].concat(ORDER_ST), function(st){
      return load('/api/orders' + qs({ status:st }), alive, function(d){
        add(list({ items:d.items, csv:'buyurtmalar', map:ORDER_MAP, title:function(o){ return '#' + o.id + ' · ' + (o.xizmat || ''); },
          actions:function(o){ return [btn('Batafsil', function(){ go('Buyurtma #' + o.id, order(o.id)); }, 'ghost')]; } }));
      });
    });
  }
  function order(id){
    return function(state, alive){
      return Promise.all([get('/api/orders/' + id + '/outcome'), get('/api/orders/' + id + '/broadcasts')]).then(function(r){
        if (!alive()) return;
        add(card('Buyurtma', r[0].order));
        if (r[0].review) add(card('Sharh', r[0].review));
        (r[0].complaints || []).forEach(function(c){ add(card('Shikoyat', c)); });
        add(head('Holatni o\'zgartirish'), form([['status','Holat','select',ORDER_ST]], r[0].order, function(all){
          return post('/api/orders/' + id + '/status', all).then(function(){ toast('✅ Saqlandi'); reload(); });
        }));
        add(row([btn('💬 Yozishma', function(){ go('Yozishma #' + id, chatView(id)); }, 'ghost')]));
        add(head('Xabar yuborilgan ustalar'), list({ items:r[1].items }));
      });
    };
  }
  function chatView(id){
    return function(state, alive){
      return load('/api/chat/admin' + qs({ order_id:id }), alive, function(d){
        if (!d.items.length) add(empty("Yozishma yo'q"));
        d.items.forEach(function(m){ add(card(m.kim + ' · ' + m.vaqt, { m:(m.matn || '') + (m.rasm ? ' [rasm]' : '') }, [['m','']])); });
      });
    };
  }
  function arxiv(state, alive){
    return load('/api/arxiv/admin', alive, function(d){
      add(list({ items:d.items, csv:'arxiv', title:function(r){ return r.kod + ' · ' + (r.texnika || ''); },
        map:[['kod','ID'],['topshirilgan','Topshirilgan'],['holat','Holat'],['mijoz_ism','Mijoz'],['mijoz_telefon','Mijoz tel.'],['usta_ism','Usta'],['usta_telefon','Usta tel.'],['texnika','Texnika'],['model','Model'],['seriya','Seriya'],['narx','Narxi'],['kafolat_kun','Kafolat (kun)'],['qismlar','Qismlar'],['muammo','Nosozlik'],['manzil','Manzil']],
        actions:function(r){ return [
          btn('💬 Yozishma', function(){ go('Yozishma ' + r.kod, chatView(r.order_id)); }, 'ghost'),
          r.kafolat_rasm_bor ? btn("📄 Kafolat qog'ozi", function(b){
            return get('/api/arxiv/admin/rasm' + qs({ order_id:r.order_id })).then(function(x){ b.replaceWith(el('img', { class:'ad-img', src:x.rasm, alt:'' })); });
          }, 'ghost') : null]; } }));
    });
  }
  function complaints(state, alive){
    return load('/api/complaints', alive, function(d){
      add(list({ items:d.items, csv:'shikoyatlar', title:function(c){ return '#' + c.id + ' · ' + (c.usta_ism || ''); },
        map:[['created_at','Sana'],['mijoz_uname','Mijoz'],['mijoz_tg_id','Mijoz ID'],['usta_tg_id','Usta ID'],['order_id','Buyurtma'],['manba','Manba'],['matn','Matn'],['status','Holat']],
        actions:function(c){ return [
          c.status !== "koʻrib_chiqildi" ? act("✅ Ko'rib chiqildi", '/api/complaints/' + c.id + '/resolve', {}, 'ok') : null,
          c.order_id ? btn('Buyurtma', function(){ go('Buyurtma #' + c.order_id, order(c.order_id)); }, 'ghost') : null]; } }));
    });
  }

  // ================= PROSHIVKA =================
  function fwAct(label, data, kind, confirmText){ return act(label, '/api/fw/admin/action', data, kind, confirmText); }
  function firmware(state, alive){
    return tabbed(state, 'tab', [['ads',"E'lonlar"],['sales','Sotuvlar'],['disputes',"E'tirozlar"],['balls','Ballar'],['cfg','Sozlama']], function(tab){
      return load('/api/fw/admin', alive, function(d){
        if (tab === 'ads') add(list({ items:d.ads.slice().sort(function(a, b){ return (b.status === 'pending') - (a.status === 'pending'); }), csv:'proshivkalar',
          title:function(a){ return '#' + a.id + ' · ' + a.kategoriya + ' ' + a.model; },
          actions:function(a){ return [
            a.status === 'pending' ? fwAct('✅ Tasdiqlash', { action:'approve', id:a.id }, 'ok') : null,
            a.status === 'pending' ? fwAct('❌ Rad etish', { action:'reject', id:a.id }, 'bad') : null,
            a.status !== 'deleted' ? fwAct("🗑 O'chirish", { action:'delete', id:a.id }, 'bad') : null]; } }));
        if (tab === 'sales') {
          add(note('Tasdiqlangan pullik sotuv: ' + d.totals.n + ' ta, ' + money(d.totals.summa) + " so'm"));
          add(list({ items:d.sales, csv:'proshivka_sotuvlar', title:function(s){ return '#' + s.id + ' · ' + (s.nomi || ''); },
            actions:function(s){ return s.status === 'yangi' ? [
              fwAct('✅ Tasdiqlash', { action:'confirm_sale', id:s.id }, 'ok'), fwAct('❌ Rad etish', { action:'reject_sale', id:s.id }, 'bad')] : []; } }));
        }
        if (tab === 'disputes') add(list({ items:d.etirozlar, title:function(c){ return "E'tiroz #" + c.id; },
          actions:function(c){ return c.status === 'yangi' ? [
            fwAct('✅ Asosli', { action:'etiroz_ha', id:c.id }, 'ok', "E'tiroz asosli: e'lon o'chadi. Davom etilsinmi?"),
            fwAct('❌ Asossiz', { action:'etiroz_yoq', id:c.id }, 'bad')] : []; } }));
        if (tab === 'balls') add(list({ items:d.ballar, csv:'ballar', title:function(b){ return (b.usta || b.id) + ' · ' + b.ball + ' ball'; },
          actions:function(b){ return [btn('± Ball', function(){
            formPage('Ball: ' + (b.usta || b.id), [['value','Miqdor (ayirish uchun -)']], {}, function(all){
              return save('/api/fw/admin/action', { action:'ball', id:b.id, value:all.value });
            });
          }, 'ghost')]; } }));
        if (tab === 'cfg') {
          add(card('Moderatsiya', { m:d.moderation ? 'yoqilgan' : "o'chirilgan" }, [['m','Holat']],
            [fwAct(d.moderation ? "O'chirish" : 'Yoqish', { action:'moderation', id:d.moderation ? 0 : 1 }, 'ghost')]));
          add(head('Ball almashtirish kursi (0 — yopiq)'), form([['obuna','Obuna narxi (ball)','number'],['top','7 kunlik TOP (ball)','number']], d.kurs, function(all){
            return post('/api/fw/admin/action', { action:'kurs', obuna:Number(all.obuna || 0), top:Number(all.top || 0) }).then(function(){ toast('✅ Saqlandi'); reload(); });
          }));
          add(card('Zaxira kanal', { b:d.backup || 'ulanmagan' }, [['b','Kanal']], [fwAct('Qolganlarini zaxiralash', { action:'backup_sync' }, 'ghost')]));
          add(form([['id',"Kanal ID (-100… , 0 — uzish)"]], {}, function(all){
            return post('/api/fw/admin/action', { action:'set_backup', id:all.id || 0 }).then(function(){ toast('✅ Saqlandi'); reload(); });
          }, '🔗 Kanalni ulash'));
        }
      });
    });
  }

  // ================= MARKET =================
  function market(state, alive){
    return tabbed(state, 'tab', [['orders','Buyurtmalar'],['parts','Qismlar'],['sections',"Bo'limlar"],['models','Modellar'],['cfg','Aloqa']], function(tab){
      if (tab === 'orders') return load('/api/market/orders', alive, function(d){
        var names = d.statuses || {};
        add(list({ items:d.items, csv:'market_buyurtmalar', title:function(o){ return '#' + o.id + ' · ' + money(o.jami) + " so'm · " + (names[o.status] || o.status); },
          map:[['created_at','Sana'],['ism','Ism'],['familya','Familiya'],['telefon','Telefon'],['manzil','Manzil'],[function(o){ return (o.items || []).map(function(i){ return (i.nomi || i.name || '') + ' × ' + (i.qty || i.soni || 1); }); },'Mahsulotlar'],['jami','Jami'],['provider',"To'lov"],['izoh','Izoh']],
          actions:function(o){ return [
            o.status === 'kutilmoqda' ? act("💳 To'landi", '/api/market/orders/' + o.id + '/confirm-paid', {}, 'ok') : null,
            btn('Holat', function(){
              formPage('Buyurtma #' + o.id, [['status','Holat','select',Object.keys(names).map(function(k){ return [k, names[k]]; })],['izoh','Izoh','area']], o,
                function(all){ return save('/api/market/orders/' + o.id + '/status', all); });
            }, 'ghost')]; } }));
      });
      if (tab === 'parts') return load('/api/market/parts', alive, function(d){
        var fields = [['cat_id','Texnika','select',CATS],['nomi','Nomi'],['nomi_ru','Nomi (ru)'],['brend','Brend'],['model','Model'],['part_no','Part raqami'],['mos_modellar','Mos modellar','area'],['holat','Holat','select',[['yangi','Yangi'],['bu','B/U'],['demontaj','Demontaj']]],['narx','Narx','number'],['narx_usta','Usta narxi','number'],['qoldiq','Qoldiq','number'],['section_id',"Bo'lim ID",'number'],['model_id','Model ID','number'],['xarakteristika','Xarakteristika (Kalit: qiymat)','area'],['rasm_b64','Rasm','image'],['faol','Faol','bool']];
        add(btn('➕ Yangi qism', function(){ formPage('Yangi qism', fields, { faol:true }, function(all){ return save('/api/market/parts', all); }); }, 'wide'));
        add(list({ items:d.items, csv:'qismlar', title:function(p){ return p.nomi; }, map:[['id','ID'],['cat_id','Texnika'],['brend','Brend'],['model','Model'],['part_no','Part №'],['narx','Narx'],['narx_usta','Usta narxi'],['qoldiq','Qoldiq'],['holat','Holat'],['faol','Faol']],
          actions:function(p){
            var init = Object.assign({}, p);
            if (Array.isArray(p.xarakteristika)) init.xarakteristika = p.xarakteristika.map(function(x){ return x.join(': '); }).join('\n');
            return [btn('✏️', function(){ formPage(p.nomi, fields, init, function(all, changed){
              if (!changed.cat_id) changed.cat_id = all.cat_id;
              if (!changed.nomi) changed.nomi = all.nomi;
              return save('/api/market/parts/' + p.id, changed); }); }, 'ghost'),
              act('🗑', '/api/market/parts/' + p.id + '/delete', {}, 'bad', p.nomi + " o'chirilsinmi?")]; } }));
      });
      if (tab === 'sections' || tab === 'models') return load('/api/market/' + tab, alive, function(d){
        var one = tab === 'sections' ? "bo'lim" : 'model';
        var fields = [['cat_id','Texnika','select',CATS],['nomi','Nomi'],['nomi_ru','Nomi (ru)'],['tartib','Tartib','number'],['faol','Faol','bool']];
        add(btn('➕ Yangi ' + one, function(){ formPage('Yangi ' + one, fields, { faol:true, tartib:0 }, function(all){ return save('/api/market/' + tab, all); }); }, 'wide'));
        add(list({ items:d.items, title:function(s){ return s.nomi; },
          actions:function(s){ return [btn('✏️', function(){ formPage(s.nomi, fields, s, function(all){ return save('/api/market/' + tab + '/' + s.id, all); }); }, 'ghost'),
            act('🗑', '/api/market/' + tab + '/' + s.id + '/delete', {}, 'bad', s.nomi + " o'chirilsinmi?")]; } }));
      });
      return load('/api/market/settings', alive, function(d){
        add(form([['phone','Telefon'],['tg','Telegram username']], d, function(all){ return post('/api/market/settings', all).then(function(){ toast('✅ Saqlandi'); }); }));
      });
    });
  }
  function usedParts(state, alive){
    return load('/api/bu/items', alive, function(d){
      add(list({ items:d.items, csv:'bu_elonlar', title:function(e){ return '#' + e.id + ' · ' + (e.nomi || e.model || ''); },
        actions:function(e){ return [
          e.rasm_soni ? btn('🖼 Rasmlar (' + e.rasm_soni + ')', function(b){
            return get('/api/bu/photos' + qs({ id:e.id })).then(function(r){
              b.replaceWith(el('div', {}, r.photos.map(function(p){ return el('img', { class:'ad-img', src:'data:image/jpeg;base64,' + p, alt:'' }); })));
            });
          }, 'ghost') : null,
          e.status === 'kutilmoqda' ? act('✅ Tasdiqlash', '/api/bu/' + e.id + '/approve', {}, 'ok') : null,
          e.status !== 'rad' ? btn('❌ Rad etish', function(){
            formPage('Rad etish #' + e.id, [['sabab','Sabab','area']], {}, function(all){ return save('/api/bu/' + e.id + '/reject', all); }, '❌ Rad etish');
          }, 'bad') : null,
          act('🗑', '/api/bu/' + e.id + '/delete', {}, 'bad', "E'lon o'chirilsinmi?")]; } }));
    });
  }
  function adj(state, alive){
    return tabbed(state, 'tab', [['products','Dasturlar'],['orders','Sotuvlar']], function(tab){
      if (tab === 'orders') return load('/api/adj/orders', alive, function(d){ add(list({ items:d.items, csv:'adj_sotuvlar', title:function(o){ return '#' + o.id + ' · ' + (o.model || ''); } })); });
      return load('/api/adj/products', alive, function(d){
        var fields = [['brend','Brend'],['model','Model'],['nomi','Nomi'],['narx','Narx','number'],['tavsif','Tavsif','area'],['tavsif_ru','Tavsif (ru)','area'],['fayl','Fayl (20 MB gacha)','file'],['faol','Faol','bool']];
        add(btn('➕ Yangi dastur', function(){ formPage('Yangi dastur', fields, { brend:'Epson', faol:true }, function(all){ return save('/api/adj/products', all); }); }, 'wide'));
        add(list({ items:d.items, title:function(p){ return p.brend + ' ' + p.model; }, map:[['nomi','Nomi'],['narx','Narx'],['file_name','Fayl'],['sotildi','Sotildi'],['faol','Faol']],
          actions:function(p){ return [btn('✏️', function(){ formPage(p.model, fields, p, function(all){ return save('/api/adj/products/' + p.id, all); }); }, 'ghost'),
            act('🗑', '/api/adj/products/' + p.id + '/delete', {}, 'bad')]; } }));
      });
    });
  }

  // ================= SERVIS, FOYDALI ILOVALAR =================
  var XIZMAT_KEY = 'xizmatlar';
  function servis(state, alive){
    return Promise.all([get('/api/servis'), get('/api/order/regions')]).then(function(r){
      if (!alive()) return;
      var d = r[0], regions = r[1].viloyatlar || [];
      var fields = [['nomi','Nomi'],['tavsif','Tavsif','area'],[XIZMAT_KEY,'Xizmatlar (vergul bilan)'],['umumiy_tel','Umumiy telefon'],['telegram','Telegram username'],['owner_tg_id','Egasi Telegram ID','number'],['status','Holat','select',STATUS],['logo_b64','Logo','image']];
      var branch = [['viloyat','Filial: viloyat','select',regions],['tuman','Filial: tuman (botdagidek)'],['manzil','Filial: manzil'],['moljal',"Filial: mo'ljal"],['telefon','Filial: telefon'],['ish_vaqti','Filial: ish vaqti']];
      function split(all){ if (all[XIZMAT_KEY] !== undefined) all[XIZMAT_KEY] = String(all[XIZMAT_KEY]).split(',').map(function(x){ return x.trim(); }).filter(Boolean); return all; }
      add(btn('➕ Yangi servis markazi', function(){
        formPage('Yangi servis', fields.concat(branch), { status:'active', owner_tg_id:0 }, function(all){
          var f = {}; branch.forEach(function(b){ f[b[0]] = all[b[0]] || ''; delete all[b[0]]; });
          all.filiallar = [f];
          return save('/api/servis/create', split(all));
        });
      }, 'wide'));
      add(list({ items:d.items, csv:'servislar', title:function(s){ return s.nomi; },
        map:[['id','ID'],['status','Holat'],['umumiy_tel','Telefon'],['telegram','Telegram'],['xizmatlar','Xizmatlar'],['owner_tg_id','Egasi'],[function(s){ return (s.filiallar || []).map(function(f){ return [f.viloyat, f.tuman, f.manzil].filter(Boolean).join(', '); }).join(' | '); },'Filiallar']],
        actions:function(s){
          var u = '/api/servis/' + s.id;
          return [
            s.status !== 'active' ? act('✅ Faollashtirish', u + '/status', { status:'active' }, 'ok') : null,
            s.status === 'pending' ? act('❌ Rad', u + '/status', { status:'rejected' }, 'bad') : null,
            s.status !== 'blocked' ? act('🚫 Blok', u + '/status', { status:'blocked' }, 'bad') : null,
            btn('✏️', function(){ formPage(s.nomi, fields, s, function(all, changed){ return save(u + '/update', split(changed)); }); }, 'ghost'),
            act('🗑', u + '/delete', {}, 'bad', s.nomi + " o'chirilsinmi?")];
        } }));
    });
  }
  function apps(state, alive){
    return load('/api/foyd/list', alive, function(d){
      var fields = [['texnika','Texnika','select',[['televizor','Televizor'],['printer','Printer'],['kompyuter','Kompyuter']]],['nomi','Nomi'],['nomi_ru','Nomi (ru)'],['tavsif','Tavsif','area'],['tavsif_ru','Tavsif (ru)','area'],['tartib','Tartib','number'],['rasm_b64','Rasm','image'],['fayl','Fayl (20 MB gacha)','file'],['faol','Faol','bool']];
      add(btn('➕ Yangi ilova', function(){ formPage('Yangi ilova', fields, { faol:true, tartib:0 }, function(all){ return save('/api/foyd/save', all); }); }, 'wide'));
      add(list({ items:d.items, title:function(a){ return a.nomi; },
        actions:function(a){ return [btn('✏️', function(){ formPage(a.nomi, fields, a, function(all, changed){ return save('/api/foyd/' + a.id, changed); }); }, 'ghost'),
          act('🗑', '/api/foyd/' + a.id + '/delete', {}, 'bad', a.nomi + " o'chirilsinmi?")]; } }));
    });
  }

  // ================= DAROMAD =================
  var INC = [['market','Market'],['adj','ADJ'],['reklama','Reklama'],['bot_reklama','Botga reklama'],['top','TOP'],['obuna','Obuna']];
  function income(state, alive){
    return tabbed(state, 'tab', [['sum','Umumiy'],['items','Yozuvlar'],['add',"Qo'shish"],['pay',"To'lovlar"],['log','Webhook']], function(tab){
      if (tab === 'sum') return Promise.all([get('/api/income/summary'), get('/api/income/monthly')]).then(function(r){
        if (!alive()) return;
        add(head('Joriy oy: ' + money(r[0].grand_total) + " so'm"));
        add(card('', r[0].categories, INC.map(function(c){ return [function(o){ return o[c[0]] ? money(o[c[0]].total) + ' (' + o[c[0]].count + ' ta)' : ''; }, c[1]]; })));
        add(head(r[1].year + '-yil: ' + money(r[1].grand_total) + " so'm"));
        add(card('', r[1], r[1].rows.map(function(x){ return [function(){ return money(x.total); }, x.month]; })));
      });
      if (tab === 'items') {
        state.cat = state.cat || 'obuna';
        add(chips(INC, state.cat, function(v){ state.cat = v; reload(); }));
        add(note('Joriy oy yozuvlari'));
        return load('/api/income/items' + qs({ category:state.cat }), alive, function(d){
          add(list({ items:d.rows || [], csv:'daromad_' + state.cat, title:function(x){ return money(x.amount) + " so'm"; },
            map:[['date','Sana'],['who','Kim'],['phone','Telefon'],['desc','Izoh'],['provider','Usul'],['status','Holat'],['amount','Summa'],['ref','Ref']],
            actions:function(x){
              var ref = String(x.ref || ''), kind = ref.charAt(0) === 'P' ? 'payment' : ref.charAt(0) === 'A' ? 'ad' : '';
              return kind ? [act("🗑 O'chirish", '/api/income/' + kind + '/' + ref.slice(1) + '/delete', {}, 'bad')] : [];
            } }));
        });
      }
      if (tab === 'add') {
        add(head('Reklama daromadi'), form([['advertiser','Reklama beruvchi'],['amount','Summa','number'],['date','Sana (KK.OO.YYYY, bo\'sh — bugun)'],['tur','Turi','select',[['reklama','Reklama'],['bot_reklama','Botga reklama']]],['note','Izoh']], {}, function(all){
          return post('/api/income/ad', all).then(function(){ toast('✅ Qo\'shildi'); reload(); });
        }, "➕ Qo'shish"));
        add(head("Ustaning to'lovi"), form([['master','Usta Telegram ID yoki telefoni'],['kind','Turi','select',[['obuna','Obuna'],['top','TOP']]],['amount','Summa','number'],['date','Sana (KK.OO.YYYY, bo\'sh — bugun)']], {}, function(all){
          return post('/api/income/payment', all).then(function(){ toast('✅ Qo\'shildi'); reload(); });
        }, "➕ Qo'shish"));
        return;
      }
      if (tab === 'pay') return load('/api/payments', alive, function(d){ add(list({ items:d.items, csv:'tolovlar', title:function(p){ return money(p.amount) + " so'm · " + p.status; } })); });
      return load('/api/payments/webhook-log', alive, function(d){ add(list({ items:d.items })); });
    });
  }

  function contracts(state, alive){
    return tabbed(state, 'tab', [['signed','Ommaviy shartnoma'],['files','Shartnoma fayllari']], function(tab){
      if (tab === 'signed') return load('/api/shartnomalar?status=barchasi', alive, function(d){
        add(list({ items:d.items, csv:'shartnomalar', title:function(s){ return s.ism || s.tg_id; } }));
      });
      return load('/api/contracts', alive, function(d){
        add(list({ items:d.items, title:function(c){ return c.contract_no || c.filename || ('#' + c.id); },
          actions:function(c){ return [btn('📥 Chatga yuborish', function(){ return post('/api/admin/send_contract', { id:c.id }).then(function(){ toast('✅ Bot chatiga yuborildi'); }); }, 'ghost')]; } }));
      });
    });
  }

  function users(state, alive){
    return load('/api/users', alive, function(d){
      add(list({ items:d.items, csv:'foydalanuvchilar', title:function(u){ return u.first_name || u.username || u.tg_id; },
        actions:function(u){ return [btn('Tarixi', function(){
          go(u.first_name || String(u.tg_id), function(st, ok){ return load('/api/analytics/user' + qs({ tg_id:u.tg_id }), ok, deep); });
        }, 'ghost')]; } }));
    });
  }

  // Noma'lum tuzilmali javobni ko'rsatish (statistika va analitika).
  function deep(d){
    add(card('', d));
    Object.keys(d).forEach(function(k){
      var v = d[k];
      if (v && typeof v === 'object') {
        if (Array.isArray(v)) {
          if (!v.length) return;
          add(head(k));
          if (typeof v[0] === 'object') add(list({ items:v }));
          else add(card('', { v:v.join(', ') }, [['v','']]));
        } else add(head(k), card('', { v:val(v) }, [['v','']]));
      }
    });
  }
  function stats(state, alive){
    return tabbed(state, 'tab', [['main','Umumiy'],['regions','Hududlar'],['ref','Takliflar'],['an','Analitika'],['events','Jurnal'],['au','Faollar'],['ai','AI']], function(tab){
      if (tab === 'ai') return Promise.all([get('/api/analytics/ai_config'), get('/api/analytics/ai_last')]).then(function(r){
        if (!alive()) return;
        if (r[1].last) add(card('Oxirgi tahlil', { t:val(r[1].last.report || r[1].last.text || r[1].last) }, [['t','']]));
        add(head('Yangi tahlil'), form([['days','Necha kunlik','number'],['question','Savol','area']], { days:30 }, function(all){
          toast('⏳ Tahlil qilinmoqda…');
          return post('/api/analytics/ai_report', all).then(reload);
        }, '🤖 Tahlil qilish'));
        add(head('AI kaliti: ' + (r[0].has_key ? r[0].key_hint : 'kiritilmagan')), form([['api_key','Yangi API kalit','password'],['model','Model']], { model:r[0].model }, function(all, changed){
          return post('/api/analytics/ai_config', changed).then(function(){ toast('✅ Saqlandi'); reload(); });
        }));
        add(head("Eski jurnalni tozalash"), form([['days','Necha kundan eskisi o\'chsin','number']], { days:180 }, function(all){
          return ask(all.days + " kundan eski analitika o'chirilsinmi?").then(function(ok){
            if (ok) return post('/api/analytics/purge', all).then(function(x){ toast("✅ O'chirildi: " + x.deleted); });
          });
        }, '🧹 Tozalash'));
      });
      var path = { main:'/api/stats', regions:'/api/stats/regions', ref:'/api/referrals/summary', an:'/api/analytics/overview?days=14', events:'/api/analytics/events?limit=300', au:'/api/analytics/users?days=30' }[tab];
      return load(path, alive, function(d){ delete d.ok; deep(d); });
    });
  }

  // ================= XABAR =================
  var TARGET = [['barchasi','Barchaga'],['faqat uz','Faqat o\'zbek tilidagilar'],['faqat ru','Faqat rus tilidagilar']];
  function broadcast(state, alive){
    return load('/api/broadcast/status', alive, function(s){
      add(card('Holat', s, [['running','Yuborilmoqda'],['total','Jami'],['sent','Yuborildi'],['failed','Xato'],['finished_at','Tugagan']]));
      add(btn('🔄 Yangilash', reload, 'ghost wide'));
      function send(path, data){
        var go_ = data.test ? Promise.resolve(true) : ask('Xabar foydalanuvchilarga yuborilsinmi? Buni bekor qilib bo\'lmaydi.');
        return go_.then(function(ok){ if (ok) return post(path, data).then(function(r){ toast('✅ Yuborilmoqda: ' + r.total); reload(); }); });
      }
      add(head('Matnli xabar'), form([['text_uz',"Matn (o'zbekcha)",'area'],['text_ru','Matn (ruscha)','area'],['target','Kimga','select',TARGET],['test','Sinov — faqat menga','bool']], { test:true }, function(all){ return send('/api/broadcast_i18n', all); }, '📨 Yuborish'));
      add(head('Reklama banneri'), form([['text','Matn','area'],['image_base64','Rasm','image'],['button_text','Tugma matni'],['button_url','Tugma havolasi'],['target','Kimga','select',TARGET]], {}, function(all){ return send('/api/ad_broadcast', all); }, '📨 Yuborish'));
    });
  }

  // ================= NARXLAR, MENYU, HUDUDLAR, SOZLAMALAR =================
  var TURLAR = [['tv','Televizor'],['kond','Konditsioner'],['xolod','Xolodilnik'],['kir','Kir mashinasi'],['suv','Suv isitgich'],['komp','Kompyuter'],['dux','Duxovka'],['mikro',"Mikroto'lqin"],['piles','Changyutgich'],['dazmol','Dazmol'],['vent','Ventilyator'],['stab','Stabilizator'],['ups','UPS'],['printer','Printer'],['boshqa','Boshqa']];
  function prices(state, alive){
    return tabbed(state, 'tab', [['calc','Kalkulyator'],['diag','Diagnostika narxi'],['video','Video havolalar']], function(tab){
      if (tab === 'calc') return load('/api/prices', alive, function(d){
        var fields = [['tur','Texnika','select',TURLAR],['nom_uz','Ish nomi'],['nom_ru','Ish nomi (ru)'],['min','Eng past narx','number'],['max','Eng yuqori narx','number'],['tartib','Tartib','number'],['faol','Faol','bool']];
        function send(extra){ return function(all){ all.faol = all.faol ? 1 : 0; return save('/api/prices', Object.assign(all, extra)); }; }
        add(btn('➕ Yangi narx', function(){ formPage('Yangi narx', fields, { faol:true, tartib:0 }, send({})); }, 'wide'));
        add(list({ items:d.items, title:function(p){ return p.nom_uz; }, map:[['tur','Texnika'],['min','Dan'],['max','Gacha'],['faol','Faol']],
          actions:function(p){ return [btn('✏️', function(){ formPage(p.nom_uz, fields, p, send({ id:p.id })); }, 'ghost'), act('🗑', '/api/prices/delete', { id:p.id }, 'bad', p.nom_uz + " o'chirilsinmi?")]; } }));
      });
      var path = tab === 'diag' ? '/api/diag_prices' : '/api/diag_links';
      return load(path, alive, function(d){
        var fields = tab === 'diag' ? [['narx','Narx'],['malumot',"Qo'shimcha ma'lumot",'area']] : [['link','Video havolasi (https://…)']];
        add(list({ items:d.items, title:function(i){ return i.texnika_uz + ' · ' + i.label_uz; }, map:tab === 'diag' ? [['narx','Narx'],['malumot',"Ma'lumot"]] : [['link','Havola']],
          actions:function(i){ return [btn('✏️', function(){ formPage(i.label_uz, fields, i, function(all){ return save(path, Object.assign({ key:i.key }, all)); }); }, 'ghost')]; } }));
      });
    });
  }
  function menu(state, alive){
    return tabbed(state, 'tab', [['btns','Menyu tugmalari'],['pages','Sahifalar']], function(tab){
      if (tab === 'btns') return load('/api/menu/buttons', alive, function(d){
        add(list({ items:d.items, title:function(b){ return b.text_uz; }, map:[['text_ru','Ruscha'],['enabled','Yoqilgan']],
          actions:function(b){ return [btn('✏️', function(){ formPage(b.text_uz, [['text_uz',"Matn (o'zbekcha)"],['text_ru','Matn (ruscha)'],['enabled','Yoqilgan','bool']], b, function(all){ return save('/api/menu/buttons', Object.assign({ key:b.key }, all)); }); }, 'ghost')]; } }));
      });
      return load('/api/pages', alive, function(d){
        var fields = [['nomi_uz','Tugma (uz)'],['nomi_ru','Tugma (ru)'],['matn_uz','Sahifa matni (uz)','area'],['matn_ru','Sahifa matni (ru)','area'],['tartib','Tartib','number'],['asosiy_menyuda','Asosiy menyuda','bool'],['faol','Faol','bool']];
        add(btn('➕ Yangi sahifa', function(){ formPage('Yangi sahifa', fields, { faol:true, asosiy_menyuda:true, tartib:0 }, function(all){ return save('/api/pages', all); }); }, 'wide'));
        add(list({ items:d.items, title:function(p){ return p.nomi_uz; }, map:[['matn_uz','Matn'],['faol','Faol']],
          actions:function(p){ return [btn('✏️', function(){ formPage(p.nomi_uz, fields, p, function(all, changed){ return save('/api/pages/' + p.id, changed); }); }, 'ghost'),
            act('🗑', '/api/pages/' + p.id + '/delete', {}, 'bad', p.nomi_uz + " o'chirilsinmi?")]; } }));
      });
    });
  }
  function regions(state, alive){
    return Promise.all([get('/api/order/regions'), get('/api/topish/regions')]).then(function(r){
      if (!alive()) return;
      var o = r[0], t = r[1];
      add(head('Buyurtma berish ochiq viloyatlar'), form([['viloyatlar','','checks',o.viloyatlar]], { viloyatlar:o.enabled_viloyatlar }, function(all){
        return post('/api/order/regions', all).then(function(){ toast('✅ Saqlandi'); });
      }));
      var tumanlar = [];
      Object.keys(t.tumanlar || {}).forEach(function(v){ t.tumanlar[v].forEach(function(x){ tumanlar.push([x, x]); }); });
      add(head('«Usta topish» ochiq viloyatlar va tumanlar'), form([['viloyatlar','Viloyatlar','checks',t.viloyatlar],['tumanlar','Tumanlar','checks',tumanlar]],
        { viloyatlar:t.enabled_viloyatlar || [], tumanlar:t.enabled_tumanlar || [] }, function(all){
          return post('/api/topish/regions', all).then(function(){ toast('✅ Saqlandi'); });
        }));
    });
  }
  function settings(state, alive){
    return load('/api/settings', alive, function(d){
      function secret(k, name){ return [k, name + (d[k + '_set'] ? ' (kiritilgan; bo\'sh — o\'zgarmaydi)' : ''), 'password']; }
      var init = Object.assign({}, d, { payme_key:'', click_secret_key:'', card_provider_token:'' });
      add(form([['order_enabled','Buyurtma berish yoqilgan','bool'],['topish_enabled','«Usta topish» yoqilgan','bool'],['subscription_enabled','Obuna majburiy','bool'],
        ['subscription_amount','Obuna narxi','number'],['subscription_days','Obuna kuni','number'],['reklama_amount','TOP narxi','number'],['reklama_days','TOP kuni','number'],['referral_bonus_days','Taklif bonusi (kun)','number'],
        ['manual_card_enabled',"Karta orqali qo'lda to'lov",'bool'],['manual_card_number','Karta raqami'],['manual_card_holder','Karta egasi'],['manual_card_bank','Bank'],
        ['payme_enabled','Payme','bool'],['payme_merchant_id','Payme merchant ID'],secret('payme_key','Payme kaliti'),
        ['click_enabled','Click','bool'],['click_merchant_id','Click merchant ID'],['click_service_id','Click service ID'],secret('click_secret_key','Click maxfiy kaliti'),['click_return_url','Click qaytish havolasi'],
        ['stars_enabled','Telegram Stars','bool'],['stars_som_per_star',"1 Star necha so'm"],
        ['card_enabled','Telegram karta to\'lovi','bool'],secret('card_provider_token','Provider token'),['card_currency','Valyuta'],['card_som_per_unit',"1 birlik necha so'm"]],
        init, function(all, changed){
          if (!Object.keys(changed).length) return toast("O'zgarish yo'q");
          return post('/api/settings', changed).then(function(){ toast('✅ Saqlandi'); reload(); });
        }));
    });
  }

  // ================= VERIFIKATSIYA =================
  var FACE_ST = { tekshiruvda:'⏳ Tekshirilmoqda', tasdiqlandi:'✅ Tasdiqlangan', rad:'❌ Rad etilgan' };
  function faces(state, alive){
    return tabbed(state, 'status', [['tekshiruvda','Kutilmoqda'],['tasdiqlandi','Tasdiqlangan'],['rad','Rad etilgan']], function(st){
      return load('/api/admin/faces', alive, function(d){
        var items = d.items.filter(function(i){ return i.holat === st; });
        if (!items.length) add(empty("Yozuv yo'q"));
        items.slice(0, 20).forEach(function(i){
          var pics = el('div', { class:'ad-faces' });
          var c = card((i.ism || i.tg_id) + ' · ' + FACE_ST[i.holat], i, [['tg_id','Telegram ID'],['telefon','Telefon'],['vaqt','Suratga olingan'],['sabab','Rad sababi']], [
            i.holat !== 'tasdiqlandi' ? act('✅ Tasdiqlash', '/api/admin/face', { tg_id:i.tg_id, qaror:true }, 'ok') : null,
            i.holat !== 'rad' ? btn('❌ Rad etish', function(){
              formPage('Rad etish: ' + (i.ism || i.tg_id), [['sabab','Sabab (ustaga yuboriladi)','area']], {}, function(all){
                return save('/api/admin/face', { tg_id:i.tg_id, qaror:false, sabab:all.sabab });
              }, '❌ Rad etish');
            }, 'bad') : null].filter(Boolean));
          c.appendChild(pics);
          i.faces.forEach(function(f){
            var img = el('img', { alt:f.step });
            pics.appendChild(img);
            get('/api/masters/' + i.tg_id + '/face/' + f.id).then(function(blob){ img.src = URL.createObjectURL(blob); }).catch(function(){ img.alt = 'surat yuklanmadi'; });
          });
          add(c);
        });
        if (items.length > 20) add(note('Yana ' + (items.length - 20) + " ta bor: avval yuqoridagilarni ko'rib chiqing."));
      });
    });
  }

  // ================= BOSH SAHIFA =================
  var SECTIONS = [
    ['👨‍🔧','Ustalar', masters, 'ustalar'], ['🪪','Verifikatsiya', faces, 'yuz'], ['📦','Buyurtmalar', orders], ['🗄','Arxiv', arxiv], ['⚠️','Shikoyatlar', complaints, 'shikoyatlar'],
    ['💾','Proshivka', firmware, 'proshivka'], ['🛒','Market', market], ['♻️','B/U qismlar', usedParts, 'bu'], ['🖨','Printer ADJ', adj],
    ['🏢','Servis markazlari', servis], ['🧰','Foydali ilovalar', apps], ['💰','Daromad', income], ['📄','Shartnomalar', contracts],
    ['👥','Foydalanuvchilar', users], ['📢','Xabar yuborish', broadcast], ['📊','Statistika', stats], ['🏷','Narxlar', prices],
    ['🧭','Menyu va sahifalar', menu], ['🗺','Hududlar', regions], ['⚙️','Sozlamalar', settings]
  ];
  function home(state, alive){
    return load('/api/admin/me', alive, function(d){
      add(el('div', { class:'ad-grid' }, SECTIONS.map(function(s){
        var n = s[3] && d.soni[s[3]];
        return el('button', { type:'button', class:'ad-tile', on:{ click:function(){ go(s[1], s[2]); } } },
          [el('span', { class:'ic' }, s[0]), el('span', {}, s[1]), n ? el('i', {}, n) : null]);
      })));
      add(note("Botni va ilovani GitHub'ga joylashtirish faqat kompyuterdagi paneldan qilinadi."));
    });
  }

  // ---------- ochish / yopish ----------
  var CSS = '#adm{position:fixed;inset:0;z-index:2147483000;overflow-y:auto;background:var(--tg-theme-bg-color,#0f1420);color:var(--tg-theme-text-color,#eef1f7);font:14px/1.45 system-ui,sans-serif;-webkit-overflow-scrolling:touch}' +
    '#adm *{box-sizing:border-box}#adm .ad-top{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:10px;padding:12px 16px;background:inherit;background-color:var(--tg-theme-bg-color,#0f1420);border-bottom:1px solid rgba(128,128,128,.25)}' +
    '#adm .ad-top b{font-size:17px;flex:1}#adm .ad-body{padding:12px 16px 48px}#adm button{font:inherit;cursor:pointer}' +
    '#adm .ad-btn{border:0;border-radius:10px;padding:9px 14px;background:var(--tg-theme-button-color,#2f7cf6);color:var(--tg-theme-button-text-color,#fff);font-weight:600}' +
    '#adm .ad-btn.ghost{background:rgba(128,128,128,.18);color:inherit}#adm .ad-btn.ok{background:#1f9d55;color:#fff}#adm .ad-btn.bad{background:#c0392b;color:#fff}#adm .ad-btn.wide{width:100%;margin:8px 0}#adm .ad-btn:disabled{opacity:.5}' +
    '#adm .ad-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}#adm .ad-tile{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:14px;border:0;border-radius:14px;background:rgba(128,128,128,.14);color:inherit;text-align:left;font-weight:600}' +
    '#adm .ad-tile .ic{font-size:24px}#adm .ad-tile i{position:absolute;top:10px;right:10px;min-width:22px;padding:1px 6px;border-radius:11px;background:#c0392b;color:#fff;font-style:normal;font-size:12px;text-align:center}' +
    '#adm .ad-card{padding:12px;margin:8px 0;border-radius:14px;background:rgba(128,128,128,.12)}#adm .ad-title{font-weight:700;margin-bottom:6px;overflow-wrap:anywhere}' +
    '#adm .ad-kv>div{display:flex;justify-content:space-between;gap:12px;padding:2px 0}#adm .ad-kv span{opacity:.65;flex:0 0 auto;max-width:45%}#adm .ad-kv b{font-weight:500;text-align:right;overflow-wrap:anywhere;white-space:pre-line;min-width:0;flex:1}' +
    '#adm .ad-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}#adm .ad-head{font-weight:700;margin:18px 0 4px}#adm .ad-note,#adm .ad-empty{opacity:.65;margin:8px 0}#adm .ad-empty{text-align:center;padding:24px 0}' +
    '#adm .ad-chips{display:flex;gap:6px;overflow-x:auto;padding:4px 0 8px}#adm .ad-chip{flex:0 0 auto;border:0;border-radius:18px;padding:7px 13px;background:rgba(128,128,128,.18);color:inherit}#adm .ad-chip.on{background:var(--tg-theme-button-color,#2f7cf6);color:var(--tg-theme-button-text-color,#fff)}' +
    '#adm .ad-lbl{display:block;margin:8px 0;font-size:13px}#adm .ad-lbl.inline{display:flex;justify-content:space-between;align-items:center;gap:10px}#adm .ad-lbl input[type=checkbox]{width:20px;height:20px}' +
    '#adm .ad-input{display:block;width:100%;margin-top:4px;padding:10px;border-radius:10px;border:1px solid rgba(128,128,128,.35);background:var(--tg-theme-secondary-bg-color,#1a2133);color:inherit;font:16px system-ui,sans-serif}' +
    '#adm .ad-checks{display:flex;flex-wrap:wrap;gap:6px 14px;max-height:220px;overflow-y:auto;margin-top:6px}#adm .ad-checks label{display:flex;gap:6px;align-items:center}' +
    '#adm .ad-faces{display:flex;gap:6px;margin-top:8px}#adm .ad-faces img{flex:1;min-width:0;border-radius:10px}' +
    '#adm .ad-img{display:block;max-width:100%;border-radius:12px;margin:8px 0}#adm .ad-toast{position:fixed;left:16px;right:16px;bottom:20px;z-index:3;padding:12px;border-radius:12px;background:#111827;color:#fff;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.4)}';

  function close(){
    if (!root) return;
    root.remove(); root = null; stack = [];
    if (TG && TG.BackButton) { try { TG.BackButton.offClick(back); TG.BackButton.hide(); } catch (e) {} }
    if (onClose) onClose();
  }
  window.AdminUI = {
    open: function(o){
      BASE = o.base; INIT = o.initData; TG = o.tg; resize = o.resize; onClose = o.onClose;
      if (root) return;
      if (!document.getElementById('admCss')) document.head.appendChild(el('style', { id:'admCss' }, CSS));
      titleEl = el('b'); body = el('div', { class:'ad-body' });
      root = el('div', { id:'adm' }, [el('div', { class:'ad-top' }, [btn('←', back, 'ghost'), titleEl, btn('✕', close, 'ghost')]), body]);
      document.body.appendChild(root);
      if (TG && TG.BackButton) { try { TG.BackButton.onClick(back); TG.BackButton.show(); } catch (e) {} }
      go('Admin panel', home);
    }
  };
})();
