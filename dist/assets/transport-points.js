'use strict';

function transportPointRegions(key=layer) {
  return (statisticTopic(key)?.regions??[]).map(getRegion).filter(Boolean);
}

function drawTransportPoints() {
  if (!isTransportPointLayer()) return;
  const spec=indicatorSpecs[layer];
  const regions=transportPointRegions();
  const ordered=regions.sort((a,b)=>(b.metrics[spec.property]??0)-(a.metrics[spec.property]??0));
  const focus=publicServiceSelection.focus;
  const limit=ordered[0]?.metrics[spec.property];
  const drawn=[];
  context.save();
  for (const row of ordered) {
    const x=view.x+row.x*view.scale,y=view.y+row.y*view.scale;
    if (x<0||x>view.width||y<0||y>view.height) continue;
    const value=row.metrics[spec.property];
    const strong=hovered===row||row.id===focus;
    const hit=legendBand===null||legendBand===indicatorBin(row,spec);
    const radius=limit>0&&value!=null?4+6*Math.sqrt(Math.max(0,value)/limit):4;
    context.globalAlpha=hit||strong?1:.35;
    context.beginPath();
    context.arc(x,y,radius+(strong?2:0),0,Math.PI*2);
    context.fillStyle=regionColor(row,spec);
    context.fill();
    context.lineWidth=strong?2:1;
    context.strokeStyle=strong?'#fff1b4':'#b5cad5ce';
    context.stroke();
    if (!strong && (view.scale<view.min*2||drawn.some(([px,py])=>Math.abs(px-x)<50&&Math.abs(py-y)<16))) continue;
    drawn.push([x,y]);
    context.font='600 10px "PingFang SC",sans-serif';
    context.textAlign='center';
    context.textBaseline='top';
    context.lineWidth=3;
    context.strokeStyle='#142831';
    context.strokeText(row.short,x,y+radius+4);
    context.fillStyle=strong?'#fff0b9':'#e1e2cf';
    context.fillText(row.short,x,y+radius+4);
  }
  context.restore();
}

function hitTransportPoint(point) {
  if (!isTransportPointLayer()) return null;
  let distance=13, hit=null;
  for (const region of transportPointRegions()) {
    const d=Math.hypot(point.x-(view.x+region.x*view.scale),point.y-(view.y+region.y*view.scale));
    if (d<distance) { distance=d; hit=region; }
  }
  return hit;
}
