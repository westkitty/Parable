import * as THREE from "three";
import { REACH_BASIN, REACH_BEDS, REACH_GROW_TICKS, type RainBed } from "../sim/island";
import { terrainHeight } from "../sim/terrain";

export class ReachGarden {
  readonly group = new THREE.Group();
  private beds: Array<{ soil: THREE.MeshStandardMaterial; stalks: THREE.InstancedMesh; flowers: THREE.InstancedMesh; matrixAt: (growth: number) => void }> = [];
  private last = [-1, -1];
  private dry = new THREE.Color("#956c43");
  private wet = new THREE.Color("#4e3d30");

  constructor() {
    this.group.name = "Far Reach rain garden";
    const stone = new THREE.DodecahedronGeometry(1, 0);
    const stoneMat = new THREE.MeshStandardMaterial({color:"#bc9c78", roughness:0.94});
    const woodMat = new THREE.MeshStandardMaterial({color:"#74513d", roughness:1});
    const stalkMat = new THREE.MeshStandardMaterial({color:"#597e37", roughness:0.93});
    const blossomMat = new THREE.MeshStandardMaterial({color:"#f5c65f", roughness:0.77});
    const pebble = (x:number,z:number,sx:number,sy:number,sz:number) => {
      const m=new THREE.Mesh(stone,stoneMat);
      m.position.set(x,terrainHeight(x,z)+sy*0.3,z);
      m.rotation.y=x+z;
      m.scale.set(sx,sy,sz);
      this.group.add(m);
    };
    // The stepping stones originate in view of the shrine, and finish between the two beds.
    for(let i=0;i<5;i++) pebble(48.9+i*0.19,-44+i*1.63,0.64,0.2,0.46);
    for(const dx of [-0.64,0.64]) pebble(REACH_BASIN.x+dx,REACH_BASIN.z,0.48,0.32,0.54);
    const soilGeo=new THREE.BoxGeometry(3.45,0.25,4.0);
    const edgeGeo=new THREE.BoxGeometry(0.24,0.39,4.22);
    const stemGeo=new THREE.ConeGeometry(0.2,1,4);
    const flowerGeo=new THREE.IcosahedronGeometry(0.26,0);

    for(const p of REACH_BEDS) {
      const y=terrainHeight(p.x,p.z)+0.22;
      // Tilt the bed and its contents to the local ground, not a floating world-horizontal slab.
      const bed=new THREE.Group();
      bed.position.set(p.x,y,p.z);
      const nx=(terrainHeight(p.x-1,p.z)-terrainHeight(p.x+1,p.z))/2;
      const nz=(terrainHeight(p.x,p.z-1)-terrainHeight(p.x,p.z+1))/2;
      bed.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(nx,1,nz).normalize());
      this.group.add(bed);
      const soil=new THREE.MeshStandardMaterial({color:this.dry,roughness:1});
      const floor=new THREE.Mesh(soilGeo,soil); floor.receiveShadow=true; bed.add(floor);
      for(const dx of [-1.73,1.73]) {
        const edge=new THREE.Mesh(edgeGeo,woodMat);
        edge.position.set(dx,0.05,0); bed.add(edge);
      }
      for(const dz of [-2.05,2.05]) {
        const edge=new THREE.Mesh(edgeGeo,woodMat);
        edge.rotation.y=Math.PI/2;edge.scale.z=0.78;edge.position.set(0,0.05,dz);bed.add(edge);
      }
      const stalks=new THREE.InstancedMesh(stemGeo,stalkMat,15);
      const flowers=new THREE.InstancedMesh(flowerGeo,blossomMat,15);
      bed.add(stalks,flowers);
      const ob=new THREE.Object3D();
      const matrixAt=(growth:number) => {
        for(let i=0;i<15;i++){
          const x=(i%3-1)*0.91+Math.sin(i*3.4)*0.15;
          const z=(Math.floor(i/3)-2)*0.7+Math.cos(i*4.1)*0.09;
          const h=0.17+growth*(0.45+(i%5)*0.10);
          ob.rotation.set(0,i,Math.sin(i*4)*0.09);
          ob.position.set(x,0.12+h/2,z);ob.scale.set(1,h,1);ob.updateMatrix();stalks.setMatrixAt(i,ob.matrix);
          ob.position.set(x,0.14+h,z);ob.scale.set(1,0.7,1);ob.updateMatrix();flowers.setMatrixAt(i,ob.matrix);
        }
        stalks.instanceMatrix.needsUpdate=flowers.instanceMatrix.needsUpdate=true;
        stalks.computeBoundingSphere(); flowers.computeBoundingSphere();
      };
      matrixAt(0);
      this.beds.push({soil,stalks,flowers,matrixAt});
    }
  }

  update(visible:boolean, tick:number, garden?: readonly RainBed[]): void {
    this.group.visible=visible;
    if(!visible)return;
    for(const [i,v] of this.beds.entries()){
      const b=garden?.[i];
      const stage=b?.bloomed? 13 : b?.plantedAt!=null ? 2+Math.min(10,Math.max(0,Math.floor((tick-b.plantedAt)*10/REACH_GROW_TICKS))) : (b?.watered??0)>0 ? 1 : 0;
      if(this.last[i]===stage)continue;
      this.last[i]=stage;
      v.soil.color.copy(stage===0?this.dry:this.wet);
      v.stalks.visible=stage>=2;
      v.flowers.visible=stage===13;
      if(stage>=2) v.matrixAt(Math.min(1,(stage-2)/10));
    }
  }
}
