(() => {
 const destinations=[['membership-link','/activate.html','Membership'],['household-link','/household.html','Household']];
 window.addEventListener('foodclub:auth-state',e=>{
  const active=e.detail?.memberAccessAvailable===true,nav=document.querySelector('.sidebar nav');
  for(const [id,href,label] of destinations){
   const existing=document.getElementById(id);
   if(!active){existing?.remove();continue;}
   if(!nav||existing)continue;
   const a=document.createElement('a');a.id=id;a.href=href;a.className='nav-item';a.style.textDecoration='none';a.textContent=label;nav.appendChild(a);
  }
 });
})();
