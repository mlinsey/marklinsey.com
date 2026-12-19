// Printed town guide. Keep the water, paths, paintings and pointer targets in
// one coordinate system, including when new projects extend the north road.
window.TsukiAtlas = (canvas, { north, windmillZ, paths, pond, districts, names }) => {
  const point = (x, z) => ({ x: (x + 120) / 240, y: (z - north + 12) / (62 - north + 12) });
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (canvas.width === w * 2 && canvas.height === h * 2)) return;
    canvas.width = w * 2;
    canvas.height = h * 2;
    const g = canvas.getContext('2d'), rand = Play.kit.mulberry(234);
    g.scale(2, 2);
    g.lineCap = g.lineJoin = 'round';
    const unit = Math.min(1.15, w / 610 + .2, h / 206);
    const X = x => point(x,0).x * w, Y = z => point(0,z).y * h;
    function oval(x,y,rx,ry,color) {
      g.fillStyle = color;
      g.beginPath(); g.ellipse(x,y,rx,ry,0,0,Math.PI * 2); g.fill();
    }
    function shape(color, ...points) {
      g.beginPath(); g.moveTo(...points[0]);
      for (const p of points.slice(1)) g.lineTo(...p);
      g.fillStyle = color; g.fill();
    }
    const shade = g.createLinearGradient(0,0,0,h);
    shade.addColorStop(0,'#f3dba3'); shade.addColorStop(.27,'#d9d88b');
    shade.addColorStop(.68,'#e7d992'); shade.addColorStop(1,'#a8bf74');
    g.fillStyle = shade; g.fillRect(0,0,w,h);
    // Distant ridges, then an uneven belt of pine woods.
    for (let i = 0; i < 2; i++) {
      for (let x = 0; x < w + 35; x += unit * (19 + rand()*38)) {
        const r = unit * (25 + rand()*34), y = 8 + i*12 + rand()*22;
        shape(i ? '#82a884' : '#8caaa1', [x-r,y+r*.67],[x,y],[x+r*.96,y+r*.67]);
        shape(i ? '#729879' : '#80999a', [x-r,y+r*.67],[x,y],[x-r*.23,y+r*.67]);
        if (!i) shape('#fff3d1',[x-r*.33,y+r*.22],[x,y],[x+r*.35,y+r*.25],[x,y+r*.14],[x-r*.12,y+r*.22]);
      }
    }
    for (let i = 0; i < w*.46; i++) {
      const x = rand()*w;
      const y = i % 2 ? h*(.19 + rand()*.12) : h*(.86 + rand()*.2);
      oval(x,y,unit*(9+rand()*24),unit*(4+rand()*12),rand()<.5 ? '#93b16a' : '#b3c270');
      for (let j = 0; j < 3; j++) {
        const a = x + rand()*15, b = y + rand()*9, r = unit*(2 + rand()*3);
        shape(rand()<.45 ? '#447962' : '#56835c',[a-r,b],[a,b-r*2.8],[a+r,b]);
        shape('#32635699',[a,b],[a,b-r*2.8],[a+r,b]);
      }
    }
    for (let i = 0; i < w*2; i++) {
      const x = rand()*w, y = rand()*h;
      oval(x,y,rand()*2+.3,.65,rand()<.5 ? '#63734840' : '#fff3be92');
    }

    for (const [color, width] of [['#fff1bd',11],['#548e81',8],['#73bfbd',6]]) {
      g.strokeStyle = color; g.lineWidth = width*w/240; g.beginPath();
      g.moveTo(X(-38),Y(16)); g.lineTo(X(-38),Y(42));
      g.bezierCurveTo(X(-38),Y(50),X(-30),Y(51),X(-36),h+12); g.stroke();
      oval(X(pond.x),Y(pond.z),pond.r*w/240 + width*.35,unit*(2.6+width*.35),color);
    }
    for (const [color, width] of [['#bc8f58',5.6],['#fff2bf',4]]) {
      g.strokeStyle = color; g.lineWidth = width*unit; g.beginPath();
      for (const [x,z,u,v] of paths) { g.moveTo(X(x),Y(z)); g.lineTo(X(u),Y(v)); }
      g.stroke();
    }
    const deck = X(-44), span = w*12/240;
    g.fillStyle = '#754630'; g.fillRect(deck,Y(25.5)-5,span,10);
    g.fillStyle = '#e8ab60';
    for (let x = 1; x < span-1; x+=4) g.fillRect(deck+x,Y(25.5)-3.5,3,7);
    for (const street of districts) {
      const cx = X(street.x);
      for (let i = 0; i < 8; i++) {
        const x = cx + (i%2 ? 1 : -1)*unit*(8 + rand()*5);
        const y = Y(-20+Math.floor(i/2)*12), r = unit*(4+rand()*2);
        g.fillStyle = '#fff1bf'; g.fillRect(x-r,y,r*2,r*1.3);
        shape(i%3 ? '#ba593a' : '#3e7875',[x-r*1.3,y],[x,y-r*1.3],[x+r*1.3,y]);
        g.fillStyle = '#754931'; g.fillRect(x-1,y+r*.45,2,r*.9);
      }
      g.font = 'bold ' + Math.round(10 + 5*unit) + 'px Georgia, serif';
      g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#fff1cb'; g.fillStyle = '#204f42';
      g.strokeText(names[street.zone],cx,Y(-39),w*.285);
      g.fillText(names[street.zone],cx,Y(-39),w*.285);
    }
    // The windmill and the moon gate bookend Main Street.
    const x = X(0), y = Y(windmillZ)-4;
    shape('#fff1c5',[x-8,y+14],[x-4,y],[x+4,y],[x+8,y+14]);
    shape('#a2472e',[x-8,y],[x,y-9],[x+8,y]);
    g.save(); g.translate(x,y); g.rotate(.58);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = '#794b34'; g.fillRect(-.8,0,1.6,14);
      g.fillStyle = '#fff9dc'; g.fillRect(1,3,3,11);
      g.rotate(Math.PI/2);
    }
    g.restore();
    g.fillStyle = '#8f4831'; g.fillRect(x-8,Y(21)-4,16,3);
    for (const side of [-1,1]) g.fillRect(x+side*5-1,Y(21)-4,2,10);
    oval(x,Y(21)-6,3,3,'#fbad39');
    for (const fold of [1/3,2/3]) {
      g.fillStyle = '#7248271f'; g.fillRect(w*fold-1,0,1,h);
      g.fillStyle = '#fff9cc45'; g.fillRect(w*fold,0,1,h);
    }
  }
  return {point, draw};
};
