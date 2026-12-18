// AG07 private Glass Gate scenery enhancement, independently optional.
// No duplicate track surfaces, no collision contacts or gameplay configuration.
const url=new URL('../../../art/ag07/courses/glass-gate-district.glb',import.meta.url);
const target=Object.freeze({id:'glass-gate',length:3582.324802,count:1791,districts:5});
const name='ag07-glass-gate-district';
export async function loadAG07GlassDistrict(){
  let asset=null,no=0,triangles=0;
  try{
    const {GLTFLoader}=await import('../../../vendor/three/loaders/GLTFLoader.js');
    asset=(await new GLTFLoader().loadAsync(url.href)).scene;
    asset.traverse(o=>{
      if(o.isMesh){
        no+=Array.isArray(o.material)?o.geometry.groups.length:1;
        triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
      }
    });
    if(no!==target.districts||triangles<100||triangles>8000)throw new Error('Unexpected Glass Gate asset mesh topology');
    asset.name=name;
  }catch(e){
    asset=null;
    console.warn('AG07 Glass Gate extra scenery unavailable; original scenery is unchanged.',e);
  }
  return Object.freeze({
    ready:!!asset,
    install({scene,track}){
      if(!asset||!scene||track?.count!==target.count||Math.abs(track.length-target.length)>.03||scene.getObjectByName(name))return null;
      scene.add(asset);
      return {group:asset,stats:()=>Object.freeze({id:target.id,districts:target.districts,triangles,draws:no,extraFramePasses:0})};
    },
  });
}
