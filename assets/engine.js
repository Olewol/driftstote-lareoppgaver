/* Driftstøtte læringsspill — felles motor. Leser window.GAME. */
(function(){
  const PREFIX = 'driftstote_';

  const game = window.GAME;
  if (!game) { console.error('Driftstøtte: ingen GAME-konfig er definert'); return; }
  // Valider minimalt GAME-objekt
  if (!game.id || !game.stages || !Array.isArray(game.stages) || game.stages.length === 0) {
    console.error('Driftstøtte: GAME mangler påkrevde felt (id, stages[])'); return;
  }

  const MAX_FAIL = (game.config && game.config.maxFail) || 2;
  const MAX_HINTS = (game.config && game.config.maxHints) || 3;

  let state = {
    stageIndex: 0,
    difficulty: 'normal',   // normal | easy
    failures: 0,
    completed: {},          // stageId -> true
    reflections: {},        // stageId -> tekst
    hintIndex: {},          // stageId -> neste hint (0..n)
    finished: false,
    introShown: false
  };

  function load(){
    try {
      const raw = localStorage.getItem(PREFIX + game.id);
      if (raw) state = Object.assign(state, JSON.parse(raw));
    } catch(e){
      console.error('Driftstøtte: kunne ikke laste lagret fremgang', e);
    }
  }
  function save(){
    try {
      localStorage.setItem(PREFIX + game.id, JSON.stringify(state));
    } catch(e){
      console.error('Driftstøtte: kunne ikke lagre fremgang', e);
    }
  }

  function escHtml(t){
    return String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":"&#39;"}[c]));
  }

  // Effektiv innhold etter valgt vanskelighetsgrad
  function effective(stage){
    if (state.difficulty === 'easy'){
      return {
        id: stage.id,
        title: stage.title,
        prompt: stage.prompt,
        type: stage.type,
        options: stage.easyOptions || stage.options,
        correct: stage.easyCorrect !== undefined ? stage.easyCorrect : stage.correct,
        hints: (stage.easyHints || stage.hints).slice(),
        reflection: stage.reflection
      };
    }
    return stage;
  }

  function curStage(){ return effective(game.stages[state.stageIndex]); }

  const app = document.getElementById('app');

  function renderControls(stage){
    if (stage.type === 'mc'){
      let html = '<div style="margin-top:8px;" role="radiogroup" aria-label="Svaralternativer">';
      (stage.options || []).forEach((opt, i)=>{
        html += '<label><input type="radio" name="ans" value="'+i+'" style="margin-right:6px;" aria-label="'+escHtml(opt)+'"> '+escHtml(opt)+'</label>';
      });
      html += '</div>';
      html += '<button class="primary" id="submitBtn">Svar</button>';
      return html;
    }
    if (stage.type === 'check'){
      let html = '<div style="margin-top:8px;" role="group" aria-label="Flervalgsalternativer">Velg alle som passer:</div>';
      (stage.options || []).forEach((opt, i)=>{
        html += '<label style="margin:6px 0;"><input type="checkbox" name="ans" value="'+i+'" style="margin-right:8px;" aria-label="'+escHtml(opt)+'"> '+escHtml(opt)+'</label>';
      });
      html += '<button class="primary" id="submitBtn">Svar</button>';
      return html;
    }
    // text
    return '<div style="margin-top:8px;"><input type="text" id="ansTxt" placeholder="Skriv svaret her…" aria-label="Tekstsvar"></div>'
           + '<button class="primary" id="submitBtn">Svar</button>';
  }

  function checkAnswer(stage){
    if (stage.type === 'mc'){
      const sel = document.querySelector('input[name="ans"]:checked');
      return sel && Number(sel.value) === stage.correct;
    }
    if (stage.type === 'check'){
      const checked = Array.from(document.querySelectorAll('input[name="ans"]:checked')).map(i => Number(i.value)).sort((a,b)=>a-b);
      const corr = (Array.isArray(stage.correct) ? stage.correct : [stage.correct]).slice().sort((a,b)=>a-b);
      return checked.length === corr.length && checked.every((v,i)=>v===corr[i]);
    }
    const val = document.getElementById('ansTxt').value.trim();
    return val.toLowerCase() === String(stage.correct).toLowerCase();
  }

  function wireStage(stage, done){
    const msg = document.getElementById('msg');
    if (done) return;

    const hintBtn = document.getElementById('hintBtn');
    const hintArea = document.getElementById('hintArea');
    hintBtn.onclick = ()=>{
      const idx = state.hintIndex[stage.id] || 0;
      if (idx < stage.hints.length){
        hintArea.textContent = 'Hint ' + (idx+1) + ': ' + escHtml(stage.hints[idx]);
        hintArea.classList.remove('hidden');
        state.hintIndex[stage.id] = idx + 1;
        save();
        hintBtn.textContent = (state.hintIndex[stage.id] >= stage.hints.length) ? 'Ingen flere hint' : 'Vis hint';
      }
    };

    document.getElementById('submitBtn').onclick = ()=>{
      const ok = checkAnswer(stage);
      if (ok){
        msg.className = 'msg ok';
        msg.textContent = 'Riktig svar.';
        state.completed[stage.id] = true;
        state.failures = 0;
        save();
        render();
      } else {
        state.failures++;
        save();
        msg.className = 'msg bad';
        msg.textContent = 'Ikke helt riktig. Prøv igjen, eller ta en hint.';
        if (state.failures >= MAX_FAIL && state.difficulty === 'normal'){
          msg.textContent += ' Du kan sette vanskelighetsnivået ned til lavt for enklere hint.';
        }
      }
    };
  }

  function renderFinished(){
    app.innerHTML = '';
    const header = document.createElement('div');
    header.className = 'game-header';
    header.innerHTML = '<div class="room">'+escHtml(game.room || 'DRIFTSTØTTE')+'</div><h1>'+escHtml(game.title)+'</h1><p class="sub">Fullført</p>';
    app.appendChild(header);
    const card = document.createElement('div');
    card.className = 'stage-card';
    card.innerHTML = '<h2>Godt arbeidet</h2>'
      + '<p>Du har fullført alle etapper i <strong>'+escHtml(game.title)+'</strong>.</p>'
      + '<p style="margin-top:12px;"><button class="primary" id="restart">Start på nytt</button></p>';
    app.appendChild(card);
    const refl = document.createElement('div');
    refl.className = 'reflection';
    refl.innerHTML = '<h3>Sluttrefleksjon</h3><ol>'
      + '<li>Hva var det viktigste du lærte i dette spillet?</li>'
      + '<li>Hva ville du ha gjort annerledes om du startet på nytt?</li>'
      + '<li>Hva er koblingen til virkelige driftstøtte-oppgaver?</li>'
      + '</ol><textarea id="finalRefl" placeholder="Skriv dine sluttnotater …"></textarea>';
    const btn = document.createElement('button');
    btn.className = 'primary';
    btn.textContent = 'Lagre notater og avslutt';
    btn.onclick = ()=>{
      state.reflections._final = document.getElementById('finalRefl').value;
      save();
      alert('Notater er lagret lokalt i nettleseren.');
    };
    refl.appendChild(btn);
    app.appendChild(refl);
    document.getElementById('restart').onclick = ()=>{
      state = { stageIndex:0, difficulty:'normal', failures:0, completed:{}, reflections:{}, hintIndex:{}, finished:false, introShown:false };
      save(); render();
    };
  }

  function render(){
    app.innerHTML = '';
    if (state.finished){ renderFinished(); return; }

    const stage = curStage();
    const done = !!state.completed[stage.id];

    // header
    const header = document.createElement('div');
    header.className = 'game-header';
    header.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;">'
      + '<div><div class="room">'+escHtml(game.room || 'DRIFTSTØTTE')+'</div>'
      + '<h1>'+escHtml(game.title)+'</h1>'
      + '<p class="sub">'+escHtml(stage.title)+'</p></div>'
      + '<div class="meta"><span>Etapp '+ (state.stageIndex+1) +' av '+ game.stages.length +'</span>'
      + '<span class="clickable" id="diffChip">Nivå: '+(state.difficulty==='normal'?'Vanlig':'Lavt')+'</span></div>'
      + '</div>';
    app.appendChild(header);
    document.getElementById('diffChip').onclick = ()=>{
      state.difficulty = state.difficulty === 'normal' ? 'easy' : 'normal';
      state.failures = 0;
      // Nullstill hint-indeks for nåværende etappe ved bytte av vanskelighetsgrad
      const stage = curStage();
      if (stage && stage.id) state.hintIndex[stage.id] = 0;
      save(); render();
    };

    // introdusjon på første etapp
    if (state.stageIndex === 0 && !done && !state.introShown){
      const story = document.createElement('div');
      story.className = 'stage-card';
      story.innerHTML = '<p style="font-style:italic;color:#9aa3b2;">'+escHtml(game.story||'')+'</p>'
        + '<p style="margin-top:8px;"><button class="primary" id="startBtn">Start oppgaven</button></p>';
      app.appendChild(story);
      document.getElementById('startBtn').onclick = ()=>{
        state.introShown = true;
        save();
        render();
      };
      return;
    }

    // progress
    const prog = document.createElement('div');
    prog.className = 'progress';
    prog.textContent = 'Fullført: '+ Object.keys(state.completed).length +' av '+ game.stages.length;
    app.appendChild(prog);

    // stage card
    const card = document.createElement('div');
    card.className = 'stage-card';
    let inner = '<h2>'+escHtml(stage.title)+'</h2><p>'+escHtml(stage.prompt)+'</p>';
    if (!done){
      inner += renderControls(stage);
      inner += '<button class="ghost" id="hintBtn">Vis hint</button>'
             + '<div id="hintArea" class="hint hidden"></div>'
             + '<div id="msg" class="msg"></div>';
    } else {
      inner += '<div class="msg ok">&#10003; Riktig svar. Etappen er fullført.</div>';
    }
    card.innerHTML = inner;
    app.appendChild(card);

    if (done){
      // refleksjon etter fullført etapp
      if (stage.reflection && stage.reflection.length){
        const refl = document.createElement('div');
        refl.className = 'reflection';
        refl.innerHTML = '<h3>Refleksjon</h3><ol>'+stage.reflection.map(r=>'<li>'+escHtml(r)+'</li>').join('')+'</ol>';
        const saved = state.reflections[stage.id] || '';
        refl.innerHTML += '<label for="refl-'+stage.id+'">Dine notater (valgfritt):</label>'
          + '<textarea id="refl-'+stage.id+'" placeholder="Skriv hva du tenker …">'+escHtml(saved)+'</textarea>';
        const btn = document.createElement('button');
        btn.className = 'primary';
        btn.textContent = (state.stageIndex < game.stages.length - 1) ? 'Neste etappe' : 'Fullfør spillet';
        btn.onclick = ()=>{
          state.reflections[stage.id] = document.getElementById('refl-'+stage.id).value;
          save();
          if (state.stageIndex < game.stages.length - 1){ state.stageIndex++; save(); render(); }
          else { state.finished = true; save(); renderFinished(); }
        };
        refl.appendChild(btn);
        app.appendChild(refl);
      } else if (state.stageIndex < game.stages.length - 1){
        const btn = document.createElement('button');
        btn.className = 'primary';
        btn.textContent = 'Neste etappe';
        btn.onclick = ()=>{ state.stageIndex++; save(); render(); };
        app.appendChild(btn);
      }
    } else {
      wireStage(stage, done);
    }
  }

  load();
  render();
})();
