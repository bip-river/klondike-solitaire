(() => {
  "use strict";
  const SUITS = ["♠","♥","♦","♣"];
  const RED = new Set(["♥","♦"]);
  const RANKS = ["","A","2","3","4","5","6","7","8","9","10","J","Q","K"];
  const $ = id => document.getElementById(id);
  let state, history = [], moves = 0, score = 0, seconds = 0, clock = null, selected = null, hintTimer = null;
  let drawMode = 1, hintsEnabled = true, autoFoundation = true, autoFinish = true, paused = false;
  let lastTouchTap=null, suppressCardClickId=null, suppressCardClickUntil=0;
  const STORAGE_KEY="heritage-klondike-save-v1";
  let preferences={textSize:"normal",highContrast:false,animationSpeed:1,soundEnabled:true,soundVolume:35};
  let audioContext=null;
  const clone = value => JSON.parse(JSON.stringify(value));
  const makeDeck = () => {
    const deck = [];
    for (const suit of SUITS) for (let rank=1; rank<=13; rank++) deck.push({suit,rank,faceUp:false,id:suit+rank});
    for (let i=deck.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
    return deck;
  };
  function freshState(){
    const deck=makeDeck(), tableau=Array.from({length:7},()=>[]);
    for(let col=0;col<7;col++) for(let row=0;row<=col;row++){const card=deck.pop();card.faceUp=row===col;tableau[col].push(card);}
    return {stock:deck,waste:[],foundations:[[],[],[],[]],tableau};
  }
  function snapshot(){history.push({state:clone(state),moves,score});}
  function setStatus(message){$("status").textContent=message;}
  function saveGame(){
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify({state,history,moves,score,seconds,drawMode,hintsEnabled,autoFoundation,autoFinish,paused,preferences}));}catch(error){setStatus("Browser storage is unavailable; this game may not be saved.");}
  }
  function validGameState(candidate){
    if(!candidate||!Array.isArray(candidate.stock)||!Array.isArray(candidate.waste)||!Array.isArray(candidate.foundations)||candidate.foundations.length!==4||!Array.isArray(candidate.tableau)||candidate.tableau.length!==7)return false;
    if(!candidate.foundations.every(Array.isArray)||!candidate.tableau.every(Array.isArray))return false;
    const expected=new Set(SUITS.flatMap(suit=>Array.from({length:13},(_,i)=>suit+(i+1))));
    const cards=[...candidate.stock,...candidate.waste,...candidate.foundations.flat(),...candidate.tableau.flat()];
    if(cards.length!==52)return false;
    const seen=new Set();
    for(const card of cards){
      if(!card||!SUITS.includes(card.suit)||!Number.isInteger(card.rank)||card.rank<1||card.rank>13||typeof card.faceUp!=="boolean"||card.id!==card.suit+card.rank||!expected.has(card.id)||seen.has(card.id))return false;
      seen.add(card.id);
    }
    if(seen.size!==52||candidate.stock.some(card=>card.faceUp)||candidate.waste.some(card=>!card.faceUp)||candidate.foundations.flat().some(card=>!card.faceUp))return false;
    for(const foundation of candidate.foundations){
      for(let i=0;i<foundation.length;i++)if(foundation[i].rank!==i+1||(i&&foundation[i].suit!==foundation[0].suit))return false;
    }
    for(const pile of candidate.tableau){
      let faceUpStarted=false;
      for(let i=0;i<pile.length;i++){
        const card=pile[i];
        if(card.faceUp)faceUpStarted=true;else if(faceUpStarted)return false;
        if(i&&pile[i-1].faceUp&&card.faceUp&&(pile[i-1].rank!==card.rank+1||cardColor(pile[i-1])===cardColor(card)))return false;
      }
    }
    return true;
  }
  function restoreGame(){
    try{
      const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||"null");
      if(!saved||!validGameState(saved.state))return false;
      state=saved.state;
      history=Array.isArray(saved.history)?saved.history.filter(entry=>entry&&validGameState(entry.state)&&Number.isFinite(Number(entry.moves))&&Number(entry.moves)>=0&&Number.isFinite(Number(entry.score))).map(entry=>({state:entry.state,moves:Number(entry.moves),score:Number(entry.score)})):[];
      moves=Number.isFinite(Number(saved.moves))&&Number(saved.moves)>=0?Number(saved.moves):0;
      score=Number.isFinite(Number(saved.score))?Number(saved.score):0;
      seconds=Number.isFinite(Number(saved.seconds))&&Number(saved.seconds)>=0?Number(saved.seconds):0;
      drawMode=saved.drawMode===3?3:1;hintsEnabled=saved.hintsEnabled!==false;autoFoundation=saved.autoFoundation!==false;autoFinish=saved.autoFinish!==false;paused=!!saved.paused;
      const prefs=saved.preferences||{};
      const speed=Number(prefs.animationSpeed);
      const volume=Number(prefs.soundVolume);
      preferences={
        textSize:prefs.textSize==="large"?"large":"normal",
        highContrast:prefs.highContrast===true,
        animationSpeed:[0,1,1.5].includes(speed)?speed:1,
        soundEnabled:prefs.soundEnabled!==false,
        soundVolume:Number.isFinite(volume)?Math.max(0,Math.min(100,volume)):35
      };
      return true;
    }catch(error){return false;}
  }
  function applyPreferences(){
    document.body.classList.toggle("large-text",preferences.textSize==="large");
    document.body.classList.toggle("high-contrast",!!preferences.highContrast);
    document.documentElement.style.setProperty("--motion-scale",String(preferences.animationSpeed));
  }
  function playSound(kind="move"){
    if(!preferences.soundEnabled||preferences.soundVolume<=0)return;
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
      audioContext=audioContext||new Audio();if(audioContext.state==="suspended")audioContext.resume();
      const duration=kind==="shuffle"?0.22:kind==="deal"?0.12:0.075,now=audioContext.currentTime;
      const buffer=audioContext.createBuffer(1,Math.ceil(audioContext.sampleRate*duration),audioContext.sampleRate),data=buffer.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*(1-i/data.length);
      const source=audioContext.createBufferSource(),filter=audioContext.createBiquadFilter(),gain=audioContext.createGain();
      source.buffer=buffer;filter.type="highpass";filter.frequency.value=kind==="shuffle"?420:850;filter.Q.value=0.6;
      const volume=preferences.soundVolume/100;gain.gain.setValueAtTime(volume*(kind==="shuffle"?0.13:0.075),now);gain.gain.exponentialRampToValueAtTime(0.001,now+duration);
      source.connect(filter);filter.connect(gain);gain.connect(audioContext.destination);source.start(now);
    }catch(error){}
  }
  function formatTime(){return String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");}
  function updateStats(){$("moves").textContent=moves;$("score").textContent=score;$("timer").textContent=formatTime();$("undo").disabled=!history.length;$("hint").disabled=!hintsEnabled;$("pause").innerHTML=paused?'▶ <span>Resume</span>':'Ⅱ <span>Pause</span>';}
  function startClock(){if(!clock&&!paused)clock=setInterval(()=>{seconds++;$("timer").textContent=formatTime();if(seconds%5===0)saveGame();},1000);}
  function stopClock(){if(clock){clearInterval(clock);clock=null;}}
  function cardColor(card){return RED.has(card.suit)?"red":"black";}
  function cardHTML(card,location,index){
    const el=document.createElement("div");el.className="card"+(card.faceUp?" "+cardColor(card):" face-down");
    el.dataset.location=location;el.dataset.index=index;el.dataset.card=card.id;el.tabIndex=0;el.setAttribute("role","button");
    el.setAttribute("aria-label",card.faceUp?RANKS[card.rank]+" of "+({ "♠":"spades","♥":"hearts","♦":"diamonds","♣":"clubs"}[card.suit]):"Face-down card");
    if(card.faceUp){el.innerHTML='<span class="corner">'+RANKS[card.rank]+'<br>'+card.suit+'</span><span class="suit-center">'+card.suit+'</span><span class="corner bottom">'+RANKS[card.rank]+'<br>'+card.suit+'</span>';}
    el.addEventListener("click",e=>{
      e.stopPropagation();
      if(suppressCardClickId===card.id&&Date.now()<=suppressCardClickUntil){suppressCardClickId=null;return;}
      onCardClick(location,index);
    });
    el.addEventListener("pointerup",e=>{
      if(e.pointerType!=="touch"||!card.faceUp)return;
      const now=Date.now();
      if(lastTouchTap&&lastTouchTap.cardId===card.id&&now-lastTouchTap.at<=380){
        lastTouchTap=null;suppressCardClickId=card.id;suppressCardClickUntil=now+500;
        if(e.cancelable)e.preventDefault();
        doubleActivateCard(location,index,card.id);
      }else lastTouchTap={cardId:card.id,location,index,at:now};
    });
    el.addEventListener("dblclick",e=>{
      e.preventDefault();e.stopPropagation();
      doubleActivateCard(location,index,card.id);
    });
    el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onCardClick(location,index);}});
    el.draggable=card.faceUp;
    el.addEventListener("dragstart",e=>{if(!card.faceUp){e.preventDefault();return;}selected={location,index};e.dataTransfer.setData("text/plain",card.id);e.dataTransfer.effectAllowed="move";el.classList.add("dragging");});
    el.addEventListener("dragend",()=>el.classList.remove("dragging"));
    return el;
  }
  function render(){
    $("stock").innerHTML="";$("waste").innerHTML="";$("foundations").innerHTML="";$("tableau").innerHTML="";
    if(state.stock.length){const back=document.createElement("div");back.className="card face-down";back.setAttribute("role","button");back.tabIndex=0;back.setAttribute("aria-label","Draw from stock");back.addEventListener("click",e=>{e.stopPropagation();drawStock();});back.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();drawStock();}});$("stock").append(back);}
    if(state.waste.length){
      const firstVisible=Math.max(0,state.waste.length-Math.min(drawMode,3));
      for(let i=firstVisible;i<state.waste.length;i++){
        const el=cardHTML(state.waste[i],"waste",i);
        el.style.top="0";el.style.left="calc(var(--card-w) * "+((i-firstVisible)*0.22)+")";el.style.zIndex=String(i-firstVisible+1);
        if(i!==state.waste.length-1){el.style.pointerEvents="none";el.setAttribute("aria-hidden","true");}
        $("waste").append(el);
      }
    }
    state.foundations.forEach((pile,i)=>{
      const target=document.createElement("div");target.className="pile foundation";target.dataset.foundation=i;target.tabIndex=0;target.setAttribute("role","button");target.setAttribute("aria-label","Foundation "+(i+1));target.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onFoundationClick(i);}});target.addEventListener("click",()=>onFoundationClick(i));target.addEventListener("dragover",e=>e.preventDefault());target.addEventListener("drop",e=>{e.preventDefault();moveToFoundation(selected,i);});
      if(pile.length){const el=cardHTML(pile[pile.length-1],"foundation"+i,pile.length-1);el.style.top="0";target.append(el);}else target.textContent=SUITS[i];
      $("foundations").append(target);
    });
    state.tableau.forEach((pile,col)=>{
      const column=document.createElement("div");column.className="column";column.dataset.column=col;column.tabIndex=0;column.setAttribute("role","button");column.setAttribute("aria-label","Tableau column "+(col+1));column.addEventListener("click",()=>onColumnClick(col));column.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onColumnClick(col);}});column.addEventListener("dragover",e=>e.preventDefault());column.addEventListener("drop",e=>{e.preventDefault();moveToColumn(selected,col);});
      let faceDownSteps=0,faceUpSteps=0;
      pile.forEach((card,index)=>{
        const el=cardHTML(card,"tableau"+col,index);
        const verticalSteps=faceDownSteps*0.22+faceUpSteps*0.31;
        el.style.top="calc(var(--card-w) * "+verticalSteps.toFixed(3)+")";
        el.style.left="0";el.style.zIndex=String(index+1);
        column.append(el);
        if(index<pile.length-1){if(card.faceUp)faceUpSteps++;else faceDownSteps++;}
      });
      column.style.minHeight="calc(var(--card-h) + var(--card-w) * "+(faceDownSteps*0.22+faceUpSteps*0.31).toFixed(3)+")";
      $("tableau").append(column);
    });
    $("stock").onclick=e=>{if(e.target===$("stock"))drawStock();};$("stock").onkeydown=e=>{if(e.target===$("stock")&&(e.key==="Enter"||e.key===" ")){e.preventDefault();drawStock();}};$("stock").tabIndex=!state.stock.length&&state.waste.length?0:-1;$("stock").setAttribute("role","button");$("stock").setAttribute("aria-label",state.stock.length?"Stock pile":state.waste.length?"Recycle waste pile":"Empty stock pile");
    updateStats();saveGame();
  }
  function getPile(location){if(location==="waste")return state.waste;if(location.startsWith("tableau"))return state.tableau[Number(location.slice(7))];if(location.startsWith("foundation"))return state.foundations[Number(location.slice(10))];return null;}
  function getRun(source){const pile=getPile(source.location);if(!pile)return [];return pile.slice(source.index);}
  function doubleActivateCard(location,index,cardId){
    if(!autoFoundation||paused||location.startsWith("foundation"))return;
    const pile=getPile(location);
    if(!pile)return;
    const currentIndex=pile.findIndex(card=>card.id===cardId);
    if(currentIndex<0||!pile[currentIndex].faceUp||!validSource({location,index:currentIndex}))return;
    const card=pile[currentIndex];
    const foundationIndex=state.foundations.findIndex(p=>p.length?p[p.length-1].suit===card.suit&&p[p.length-1].rank+1===card.rank:card.rank===1);
    if(foundationIndex>=0)moveToFoundation({location,index:currentIndex},foundationIndex);
    else setStatus("This card is not yet eligible for a foundation.");
  }
  function clearSelectionVisuals(){
    document.querySelectorAll(".card.selected").forEach(el=>el.classList.remove("selected"));
    document.querySelectorAll(".legal-target").forEach(el=>el.classList.remove("legal-target"));
  }
  function removeSource(source){
    const pile=getPile(source.location);if(!pile)return null;
    const removed=pile.splice(source.index);
    if(source.location.startsWith("tableau")&&pile.length&&!pile[pile.length-1].faceUp){pile[pile.length-1].faceUp=true;score+=5;}
    return removed;
  }
  function canPlaceOnTableau(card,pile){if(!pile.length)return card.rank===13;const top=pile[pile.length-1];return top.faceUp&&top.rank===card.rank+1&&cardColor(top)!==cardColor(card);}
  function validSource(source){
    if(!source||!Number.isInteger(source.index))return false;
    const pile=getPile(source.location);
    if(!pile||source.index<0||source.index>=pile.length)return false;
    if(source.location==="waste"&&source.index!==pile.length-1)return false;
    if(source.location.startsWith("foundation")&&source.index!==pile.length-1)return false;
    if(source.location.startsWith("tableau")){
      for(let i=source.index;i<pile.length;i++){
        if(!pile[i].faceUp)return false;
        if(i>source.index&&(pile[i-1].rank!==pile[i].rank+1||cardColor(pile[i-1])===cardColor(pile[i])))return false;
      }
    }
    return true;
  }
  function moveToColumn(source,col){
    if(paused||!Number.isInteger(col)||col<0||col>=state.tableau.length||!validSource(source))return false;
    const run=getRun(source),dest=state.tableau[col];if(!run.length||!dest||!canPlaceOnTableau(run[0],dest))return false;
    if(source.location==="tableau"+col)return false;
    snapshot();const cards=removeSource(source);dest.push(...cards);moves++;if(source.location.startsWith("foundation"))score=Math.max(0,score-15);selected=null;clearHint();render();playSound("move");setStatus("Good move. Keep alternating colors as you build down.");startClock();autoCompleteIfReady();return true;
  }
  function moveToFoundation(source,index){
    if(paused||!Number.isInteger(index)||index<0||index>=state.foundations.length||!validSource(source))return false;
    const run=getRun(source);if(run.length!==1)return false;const card=run[0],dest=state.foundations[index];if(dest.length?dest[dest.length-1].suit!==card.suit||dest[dest.length-1].rank+1!==card.rank:card.rank!==1)return false;
    snapshot();removeSource(source);dest.push(card);moves++;score+=10;selected=null;clearHint();render();playSound("foundation");setStatus("Card moved to its foundation.");startClock();checkWin();autoCompleteIfReady();return true;
  }
  function onCardClick(location,index){
    if(paused)return;
    const source={location,index};
    if(selected){
      if(selected.location===location&&selected.index===index){selected=null;clearSelectionVisuals();setStatus("Selection cleared.");return;}
      if(location.startsWith("tableau")&&moveToColumn(selected,Number(location.slice(7))))return;
      if(location.startsWith("foundation")&&moveToFoundation(selected,Number(location.slice(10))))return;
    }
    const pile=getPile(location);
    if(!pile||!pile[index]||!pile[index].faceUp){
      if(location.startsWith("tableau")){selected=null;clearSelectionVisuals();onColumnClick(Number(location.slice(7)));}
      return;
    }
    if(location.startsWith("foundation"))return;
    clearSelectionVisuals();selected=source;
    const el=document.querySelector('[data-location="'+location+'"][data-index="'+index+'"]');if(el)el.classList.add("selected");
    state.tableau.forEach((column,col)=>{if(moveAllowedForHint(source,col)){const target=document.querySelector('[data-column="'+col+'"]');if(target)target.classList.add("legal-target");}});
    if(getRun(source).length===1)state.foundations.forEach((foundation,i)=>{
      const card=getRun(source)[0],legal=foundation.length?foundation[foundation.length-1].suit===card.suit&&foundation[foundation.length-1].rank+1===card.rank:card.rank===1;
      if(legal){const target=document.querySelector('[data-foundation="'+i+'"]');if(target)target.classList.add("legal-target");}
    });
    setStatus("Choose a highlighted column or foundation. Double-tap or double-click an eligible card to move it to a foundation.");
  }
  function onColumnClick(col){
    if(paused)return;
    if(selected){if(moveToColumn(selected,col))return;return;}
    const pile=state.tableau[col];if(pile.length&&!pile[pile.length-1].faceUp){snapshot();pile[pile.length-1].faceUp=true;moves++;score+=5;render();playSound("draw");setStatus("A hidden card has been turned over.");startClock();autoCompleteIfReady();}
  }
  function onFoundationClick(index){if(paused)return;if(selected){if(moveToFoundation(selected,index))return;setStatus("Only the next card of a suit can be placed here.");return;}const wasteTop=state.waste.length-1;if(wasteTop>=0&&moveToFoundation({location:"waste",index:wasteTop},index))return;setStatus("Only the next card of a suit can be placed here.");}
  function drawStock(){
    if(paused)return;
    clearHint();selected=null;
    if(state.stock.length){snapshot();const count=Math.min(drawMode,state.stock.length);for(let i=0;i<count;i++){const card=state.stock.pop();card.faceUp=true;state.waste.push(card);}moves++;render();playSound("draw");setStatus(count===1?"One card drawn. Play it to a column or foundation.":count+" cards drawn. Play the top waste card.");startClock();}
    else if(state.waste.length){snapshot();state.stock=state.waste.map(c=>({...c,faceUp:false}));state.waste=[];moves++;render();playSound("shuffle");setStatus("Stock recycled. Draw again when ready.");startClock();}
  }
  function undo(){if(!history.length)return;const prev=history.pop();state=prev.state;moves=prev.moves;score=prev.score;selected=null;clearHint();render();setStatus("Last move undone.");}
  function legalMoves(){
    const found=[];
    const sources=[{location:"waste",index:state.waste.length-1},...state.tableau.map((p,i)=>({location:"tableau"+i,index:p.length-1}))];
    state.tableau.forEach((p,i)=>p.forEach((c,j)=>{if(c.faceUp)sources.push({location:"tableau"+i,index:j});}));
    for(const s of sources){if(!validSource(s))continue;const run=getRun(s);if(run.length===1){for(let f=0;f<4;f++){const d=state.foundations[f];if(d.length?d[d.length-1].suit===run[0].suit&&d[d.length-1].rank+1===run[0].rank:run[0].rank===1)return [{source:s,target:"foundation"+f}];}}
      for(let col=0;col<7;col++)if(moveAllowedForHint(s,col))found.push({source:s,target:"tableau"+col});
    }
    if(found.length)return found;
    if(state.stock.length||state.waste.length)return [{source:null,target:"stock"}];
    return [];
  }
  function moveAllowedForHint(s,col){const run=getRun(s),dest=state.tableau[col];return validSource(s)&&run.length>0&&!(s.location==="tableau"+col)&&canPlaceOnTableau(run[0],dest);}
  function clearHint(){if(hintTimer)clearTimeout(hintTimer);document.querySelectorAll(".hinted").forEach(el=>el.classList.remove("hinted"));}
  function hint(){if(!hintsEnabled||paused)return;clearHint();const options=legalMoves();if(!options.length){setStatus("No available moves. Try undo or start a new game.");return;}const move=options[0];if(move.source){const el=document.querySelector('[data-location="'+move.source.location+'"][data-index="'+move.source.index+'"]');if(el)el.classList.add("hinted");}else $("stock").classList.add("hinted");const target=move.target==="stock"?$("stock"):move.target.startsWith("foundation")?document.querySelector('[data-foundation="'+move.target.slice(10)+'"]'):document.querySelector('[data-column="'+move.target.slice(7)+'"]');if(target)target.classList.add("hinted");setStatus(move.target==="stock"?"Try drawing the next card.":"A possible move is highlighted.");hintTimer=setTimeout(clearHint,2200);}
  function checkWin(){if(state.foundations.every(p=>p.length===13)){stopClock();$("win-summary").textContent="Completed in "+formatTime()+" with "+moves+" moves and a score of "+score+"."; $("win-dialog").showModal();}}
  let autoCompleting=false;
  function autoCompleteIfReady(){
    if(!autoFinish||autoCompleting||paused||state.stock.length||state.waste.length||state.tableau.some(p=>p.some(c=>!c.faceUp)))return;
    autoCompleting=true;let moved=0,progress=true;
    while(progress){
      progress=false;
      for(let col=0;col<state.tableau.length;col++){
        const pile=state.tableau[col];if(!pile.length)continue;
        const card=pile[pile.length-1],fi=state.foundations.findIndex(p=>p.length?p[p.length-1].suit===card.suit&&p[p.length-1].rank+1===card.rank:card.rank===1);
        if(fi>=0){snapshot();pile.pop();state.foundations[fi].push(card);moves++;score+=10;moved++;progress=true;}
      }
    }
    autoCompleting=false;
    if(moved){render();playSound("foundation");setStatus("The remaining available foundation moves were completed automatically.");checkWin();}
  }
  function newGame(mode=drawMode){stopClock();drawMode=Number(mode)===3?3:1;paused=false;lastTouchTap=null;suppressCardClickId=null;suppressCardClickUntil=0;state=freshState();history=[];moves=0;score=0;seconds=0;selected=null;clearHint();render();$("draw-mode").value=String(drawMode);$("hints-enabled").checked=hintsEnabled;$("auto-foundation").checked=autoFoundation;$("auto-finish").checked=autoFinish;$("new-game").querySelector("span").textContent="New game";$("status").textContent="New "+(drawMode===1?"Draw One":"Draw Three")+" game dealt. Select the stock to draw.";$("mode-label").textContent=drawMode===1?"DRAW ONE":"DRAW THREE";playSound("deal");startClock();}
  $("open-settings").addEventListener("click",()=>{ $("text-size").value=preferences.textSize;$("high-contrast").checked=preferences.highContrast;$("animation-speed").value=String(preferences.animationSpeed);$("sound-enabled").checked=preferences.soundEnabled;$("sound-volume").value=String(preferences.soundVolume);$("settings-dialog").showModal();});
  $("save-settings").addEventListener("click",()=>{preferences={textSize:$("text-size").value,highContrast:$("high-contrast").checked,animationSpeed:Number($("animation-speed").value),soundEnabled:$("sound-enabled").checked,soundVolume:Number($("sound-volume").value)};applyPreferences();$("settings-dialog").close();saveGame();setStatus("Settings saved on this device.");});
  $("cancel-settings").addEventListener("click",()=>$("settings-dialog").close());
  $("new-game").addEventListener("click",()=>{$("draw-mode").value=String(drawMode);$("hints-enabled").checked=hintsEnabled;$("auto-foundation").checked=autoFoundation;$("auto-finish").checked=autoFinish;$("new-game-dialog").showModal();});
  $("start-new-game").addEventListener("click",()=>{drawMode=Number($("draw-mode").value)===3?3:1;hintsEnabled=$("hints-enabled").checked;autoFoundation=$("auto-foundation").checked;autoFinish=$("auto-finish").checked;$("new-game-dialog").close();newGame(drawMode);});
  $("cancel-new-game").addEventListener("click",()=>$("new-game-dialog").close());
  $("restart").addEventListener("click",()=>newGame(drawMode));$("undo").addEventListener("click",undo);$("hint").addEventListener("click",hint);
  $("pause").addEventListener("click",()=>{paused=!paused;if(paused){stopClock();selected=null;clearHint();setStatus("Game paused. Select Resume when you are ready.");}else{startClock();setStatus("Game resumed.");}render();});
  $("play-again").addEventListener("click",()=>{$("win-dialog").close();newGame(drawMode);});
  const restored=restoreGame();applyPreferences();if(!restored)state=freshState();$("mode-label").textContent=drawMode===1?"DRAW ONE":"DRAW THREE";render();if(paused){stopClock();setStatus("Saved game restored in a paused state. Select Resume to continue.");}else{startClock();if(restored)setStatus("Your saved game has been restored.");}
  window.addEventListener("pagehide",saveGame);
})();