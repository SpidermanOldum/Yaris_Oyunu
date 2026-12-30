/* Sürüş merkezi seçim özeti ve HUD dünya menüsü */
(function(){
  'use strict';
  const menu=document.getElementById('screen-menu');
  const map=document.getElementById('map-select'),car=document.getElementById('car-select');
  const title=document.getElementById('showcase-name'),vehicle=document.getElementById('showcase-car');
  function refresh(){
    const open=!!menu.querySelector('[data-play="open"].active');
    title.textContent=open?'Açık Dünya':(map.selectedOptions[0]?.textContent||'Rota');
    vehicle.textContent=car.selectedOptions[0]?.textContent||'';
    menu.querySelectorAll('.segmented .chip').forEach(b=>b.setAttribute('aria-pressed',String(b.classList.contains('active'))));
  }
  let pending=false;
  function schedule(){
    if(pending)return;
    pending=true;queueMicrotask(()=>{pending=false;refresh();});
  }
  menu.addEventListener('click',schedule);
  menu.addEventListener('change',schedule);
  const observer=new MutationObserver(schedule);
  menu.querySelectorAll('.segmented .chip').forEach(b=>observer.observe(b,{attributes:true,attributeFilter:['class']}));
  refresh();
  const env=document.querySelector('.environment-hud'),toggle=document.getElementById('environment-toggle');
  function close(){env.classList.remove('expanded');toggle.setAttribute('aria-expanded','false');}
  toggle.addEventListener('click',()=>{
    const on=env.classList.toggle('expanded');toggle.setAttribute('aria-expanded',String(on));
  });
  document.addEventListener('pointerdown',e=>{if(!env.contains(e.target))close();});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&env.classList.contains('expanded')){close();toggle.focus();e.stopPropagation();}
  },true);
  document.getElementById('btn-start').addEventListener('click',close);
  document.getElementById('btn-pause').addEventListener('click',close);
})();
