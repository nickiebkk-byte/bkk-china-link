const artworkMenu=['คลังภาพ','图库','Artwork gallery'];
const artworkItems=__ARTWORK_INDEX__;
function artworkPage(){
 if(accountState.member.role!=='homepro')return '';
 const groups={
  'Logos and Icons':t('โลโก้และไอคอน','标志与图标','Logos and icons'),
  'Mascots and Illustrations':t('มาสคอตและภาพประกอบ','吉祥物和插图','Mascots and illustrations'),
  'Dashboard and Workflow':t('แดชบอร์ดและขั้นตอนงาน','仪表板与工作流程','Dashboard and workflow'),
  'Reference':t('ภาพอ้างอิง','参考图','Reference')
 };
 return Object.entries(groups).map(([group,label])=>{
  const images=artworkItems.filter(item=>item.category===group&&(group!=='Reference'||accountState.owner));
  return images.length?'<section class="card"><h2>'+label+'</h2><div class="artwork-grid">'+images.map(item=>{
   const src='/artwork/'+item.key+'.webp';
   return '<figure><a href="'+src+'" target="_blank" rel="noopener"><img src="'+src+'" loading="lazy" alt="'+esc(item.title)+'"></a><figcaption>'+esc(item.title)+'</figcaption></figure>';
  }).join('')+'</div></section>':'';
 }).join('');
}
