"""Draws INTRO1 hero (web metadata-project/public/img/kride/intro1_hero.svg) as a PNG for the app.

React Native has no SVG renderer here, so this script redraws the same shapes with Pillow
(8x supersampled) and cuts the 16:10 frame the web slot shows (object-fit: cover).
Run: python3 -I scripts/render_intro1_hero.py  -> writes assets/kride/intro1_hero.png
"""
import math, os, numpy as np
from PIL import Image, ImageDraw, ImageFont
S=8; W,H=360,280
canvas=Image.new('RGBA',(W*S,H*S),(0,0,0,255))
def hexc(h,a=255):
    h=h.lstrip('#'); return (int(h[0:2],16),int(h[2:4],16),int(h[4:6],16),a)
def comp(layer,op=1.0):
    global canvas
    if op<1:
        a=np.array(layer); a[...,3]=(a[...,3]*op).astype(np.uint8); layer=Image.fromarray(a)
    canvas=Image.alpha_composite(canvas,layer)
def L(): return Image.new('RGBA',canvas.size,(0,0,0,0))
def tf(tx=0,ty=0,rot=0):
    c,s=math.cos(math.radians(rot)),math.sin(math.radians(rot))
    return lambda x,y:((tx+x*c-y*s)*S,(ty+x*s+y*c)*S)
I=tf()
yy,xx=np.mgrid[0:H*S,0:W*S].astype(np.float32)/S
# bg radial
t=np.clip(np.sqrt(((xx-180)/(0.6*360))**2+((yy-112)/(0.6*280))**2),0,1)[...,None]
c0=np.array(hexc('#1a0a2e')[:3]);c1=np.array([0,0,0])
bg=(c0*(1-t)+c1*t).astype(np.uint8)
canvas=Image.fromarray(np.dstack([bg,np.full(bg.shape[:2],255,np.uint8)]),'RGBA')
# spot glow ellipse
t=np.sqrt(((xx-180)/140)**2+((yy-140)/100)**2)
a=np.where(t<=1,0.3*(1-np.clip(t,0,1)),0)
r,g,b,_=hexc('#ff2d55')
lay=np.dstack([np.full(a.shape,r),np.full(a.shape,g),np.full(a.shape,b),(a*255)]).astype(np.uint8)
comp(Image.fromarray(lay,'RGBA'))
def circle(cx,cy,rad,fill=None,stroke=None,sw=0,op=1,T=I):
    l=L();d=ImageDraw.Draw(l);x,y=T(cx,cy);R=rad*S
    if fill: d.ellipse([x-R,y-R,x+R,y+R],fill=fill)
    if stroke: d.ellipse([x-R-sw*S/2,y-R-sw*S/2,x+R+sw*S/2,y+R+sw*S/2],outline=stroke,width=int(sw*S))
    comp(l,op)
for cx,cy,rr,f,o in [(40,30,1.5,'#ffffff',.7),(90,15,1,'#ffffff',.5),(150,22,1.5,'#ffffff',.8),(220,10,1,'#ffffff',.6),(290,25,1.5,'#ffffff',.7),(330,50,1,'#ff2d55',.8),(320,14,1.5,'#ffffff',.5),(60,60,1,'#a78bfa',.7),(18,90,1.5,'#ffffff',.4),(340,90,1,'#ffffff',.6),(250,50,1.5,'#fbbf24',.6)]:
    circle(cx,cy,rr,fill=hexc(f),op=o)
def poly(pts,fill,op=1,T=I):
    l=L();ImageDraw.Draw(l).polygon([T(x,y) for x,y in pts],fill=fill);comp(l,op)
def line(x1,y1,x2,y2,col,sw,op=1,T=I,cap='round'):
    l=L();d=ImageDraw.Draw(l);p1,p2=T(x1,y1),T(x2,y2);w=int(sw*S)
    d.line([p1,p2],fill=col,width=w)
    if cap=='round':
        for p in (p1,p2): d.ellipse([p[0]-w/2,p[1]-w/2,p[0]+w/2,p[1]+w/2],fill=col)
    comp(l,op)
# plane
P=tf(268,38,-25)
poly([(0,0),(22,-5),(22,5)],hexc('#f2eaff'),.9,P)
poly([(8,-5),(14,-13),(18,-5)],hexc('#ffffff'),.7,P)
poly([(8,5),(14,13),(18,5)],hexc('#ffffff'),.7,P)
poly([(0,-1),(-8,-4),(-6,0),(-8,4),(0,1)],hexc('#ffffff'),.6,P)
x=-8
while x>-40:
    line(x,0,max(x-4,-40),0,hexc('#ffffff'),1.5,.3,P,cap=None); x-=7
# stage glow
l=L();ImageDraw.Draw(l).ellipse([60*S,203*S,300*S,227*S],fill=hexc('#ff2d55'));comp(l,.15)
poly([(130,215),(90,130),(110,130)],hexc('#fbbf24'),.08)
poly([(230,215),(250,130),(270,130)],hexc('#a78bfa'),.08)
poly([(165,215),(155,100),(205,100),(195,215)],hexc('#ff2d55'),.07)
# stage platform gradient
mask=L();ImageDraw.Draw(mask).rounded_rectangle([60*S,208*S,300*S,218*S],radius=5*S,fill=(255,255,255,255))
t=np.clip((yy-208)/10,0,1)[...,None]
c0=np.array(hexc('#ff2d55')[:3]);c1=np.array(hexc('#c0005a')[:3])
gcol=(c0*(1-t)+c1*t).astype(np.uint8)
m=np.array(mask)[...,3]
comp(Image.fromarray(np.dstack([gcol,m]),'RGBA'),.7)
l=L();ImageDraw.Draw(l).rounded_rectangle([80*S,218*S,280*S,222*S],radius=2*S,fill=hexc('#c0005a'));comp(l,.5)
def quad(p0,p1,p2,n=40):
    return [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0],(1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1]) for t in [i/n for i in range(n+1)]]
def person(tx,ty,head,bodyw,bodyq,col,sw,arms,op,legs):
    T=tf(tx,ty)
    l=L();d=ImageDraw.Draw(l)
    pts=[T(*p) for p in quad((-bodyw,0),(0,bodyq),(bodyw,0))]
    d.polygon(pts,fill=hexc('#1a0a2e'))
    w=int(sw*S);d.line(pts,fill=hexc(col),width=w,joint='curve')
    for p in (pts[0],pts[-1]): d.ellipse([p[0]-w/2,p[1]-w/2,p[0]+w/2,p[1]+w/2],fill=hexc(col))
    x,y=T(0,head[0]);R=head[1]*S
    d.ellipse([x-R,y-R,x+R,y+R],fill=hexc('#1a0a2e'))
    d.ellipse([x-R-w/2,y-R-w/2,x+R+w/2,y+R+w/2],outline=hexc(col),width=w)
    for (a,b,c,e) in arms+legs:
        p1,p2=T(a,b),T(c,e);d.line([p1,p2],fill=hexc(col),width=w)
        for p in (p1,p2): d.ellipse([p[0]-w/2,p[1]-w/2,p[0]+w/2,p[1]+w/2],fill=hexc(col))
    comp(l,op)
person(120,155,(-40,9),10,-28,'#ff2d55',1.5,[(-14,-18,-22,-6),(14,-18,20,-32)],.9,[(-5,0,-8,16),(5,0,8,16)])
person(180,148,(-44,11),12,-32,'#ffffff',2,[(-16,-20,-26,-36),(16,-20,26,-8)],1,[(-6,0,-9,18),(6,0,9,18)])
T=tf(180,148)
circle(27,-7,4,stroke=hexc('#fbbf24'),sw=1.5,T=T)
line(27,-3,27,4,hexc('#fbbf24'),1.5,T=T,cap=None)
person(240,155,(-40,9),10,-28,'#a78bfa',1.5,[(-14,-18,-20,-32),(14,-18,22,-6)],.9,[(-5,0,-8,16),(5,0,8,16)])
# notes
font=lambda sz:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',int(sz*S))
for x,y,sz,ch in [(48,145,18,'♪'),(295,130,14,'♫'),(75,110,12,'♩')]:
    l=L();ImageDraw.Draw(l).text((x*S,y*S),ch,font=font(sz),fill=hexc('#fbbf24'),anchor='ls');comp(l,.7)
# pin
def cubic(p0,p1,p2,p3,n=40):
    out=[]
    for i in range(n+1):
        t=i/n;mt=1-t
        out.append((mt**3*p0[0]+3*mt*mt*t*p1[0]+3*mt*t*t*p2[0]+t**3*p3[0],mt**3*p0[1]+3*mt*mt*t*p1[1]+3*mt*t*t*p2[1]+t**3*p3[1]))
    return out
pin=cubic((0,0),(-12,-12),(-12,-30),(0,-30))+cubic((0,-30),(12,-30),(12,-12),(0,0))
PT=tf(310,155)
poly(pin,hexc('#ff2d55'),.85,PT)
circle(0,-20,5,fill=hexc('#ffffff'),op=.9,T=PT)
line(0,0,0,8,hexc('#ff2d55'),1.5,.5,PT,cap=None)
spark1=[(55,170),(57,165),(59,170),(64,172),(59,174),(57,179),(55,174),(50,172)]
spark2=[(295,70),(296.5,66),(298,70),(302,71.5),(298,73),(296.5,77),(295,73),(291,71.5)]
spark3=[(28,140),(29,137),(30,140),(33,141),(30,142),(29,145),(28,142),(25,141)]
poly(spark1,hexc('#fbbf24'),.8);poly(spark2,hexc('#fbbf24'),.48);poly(spark3,hexc('#ffffff'),.5)
out=canvas.convert('RGB').resize((1080,840),Image.LANCZOS)
out.save('/tmp/intro1_hero_full.png',optimize=True)
# 16:10 cover crop like the web slot (width fills, crop top/bottom equally)
h=int(1080*10/16);top=(840-h)//2
out.crop((0,top,1080,top+h)).save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'kride', 'intro1_hero.png'),optimize=True)
print(out.size,h,top)
