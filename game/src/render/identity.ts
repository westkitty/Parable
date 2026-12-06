import { type GodMark } from "../sim/island";

/** Player identity marks are deliberately unrelated to any miracle gesture. */
export function drawMark(g: CanvasRenderingContext2D, mark: GodMark, size = 60): void {
  g.save();g.scale(size/60,size/60);g.beginPath();
  if (mark === "reed") {
    g.moveTo(0,50);g.quadraticCurveTo(-18,3,4,-49);
    g.moveTo(-3,15);g.quadraticCurveTo(-23,7,-34,-22);
    g.moveTo(-4,-6);g.quadraticCurveTo(21,-8,33,-37);
  } else if (mark === "sun") {
    g.arc(0,0,25,0,Math.PI*2);
    for(let j=0;j<8;j++){const a=j*Math.PI/4;g.moveTo(37*Math.cos(a),37*Math.sin(a));g.lineTo(52*Math.cos(a),52*Math.sin(a));}
  } else {
    g.moveTo(0,49);g.lineTo(0,-48);g.moveTo(0,7);g.lineTo(-34,-23);g.lineTo(-34,-39);
    g.moveTo(0,7);g.lineTo(34,-23);g.lineTo(34,-39);
  }
  g.stroke();g.restore();
}
