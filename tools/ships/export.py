"""Ship `which` as light parts for the film: hull and glass (cut apart along the edge of the glass), a far version, the room inside, engines, legs.
python export.py WHICH OUT.bin"""
import sys,json,math,hashlib,os,inspect,numpy as np,bpy
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from ships import ALL
import form
from form import mesh,grad,step
from mathutils import Vector
which=int(sys.argv[1]); out=sys.argv[2]; s=ALL[which](); K=s['S']
TARGET=dict(near=46000,mid=12000,far=2600)
cell=.03; key=hashlib.md5((inspect.getsource(ALL[which])+open('form.py').read()+str(cell)).encode()).hexdigest()[:10]; fn=f'fine-{which}-{key}.npz'
if os.path.exists(fn): v,n,f=[np.load(fn)[k] for k in 'vnf']
else: v,n,f=mesh(s['d'],s['box'],cell); np.savez(fn,v=v,n=n,f=f)
D=lambda p:s['d'](p).astype(np.float64)
T=lambda v:(v[:,0],v[:,1],v[:,2])
def settle(v,rounds=4):
    v=v.copy(); seam=np.abs(v[:,0])<1e-4
    for _ in range(rounds):
        g=grad(D,T(v)); g[seam,0]=0; q=(g*g).sum(1)+1e-3; st=(D(T(v))/q)[:,None]*g; l=np.linalg.norm(st,axis=1,keepdims=True); v-=st*np.minimum(1,.03/np.maximum(l,1e-9))
    g=grad(D,T(v)); g[seam,0]=0; return v,g/np.maximum(np.linalg.norm(g,axis=1,keepdims=True),1e-9)
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
def decimate(v,f,many):
    # One half, so that both sides come out the same.
    h=f[(v[f][:,:,0].mean(1)>0)]; u,i=np.unique(h,return_inverse=True); hv=v[u]; hf=i.reshape(-1,3)
    me=bpy.data.meshes.new('d'); me.from_pydata(hv.tolist(),[],hf.tolist()); o=bpy.data.objects.new('d',me); S.collection.objects.link(o)
    m=o.modifiers.new('d','DECIMATE'); m.ratio=many/2/len(hf); m.use_collapse_triangulate=True
    g=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); g.calc_loop_triangles()
    w=np.array([q.co for q in g.vertices]); t=np.array([q.vertices[:] for q in g.loop_triangles]); bpy.data.objects.remove(o)
    w[np.abs(w[:,0])<2e-3,0]=0; return w,t
G=lambda v:np.asarray(s['marks'](T(v))['glass'])*np.ones(len(v))
def cut(v,n,f):
    """Splits the triangles along the edge of the glass. Returns v, n, hull faces, glass faces, and the edges between them."""
    g=G(v); g[np.abs(g)<2e-3]=2e-3; V=list(v); idx={}; mixed=(g[f]>0).any(1)&(g[f]<0).any(1)
    pairs=set()
    for t in f[mixed]:
        for a,b in((t[0],t[1]),(t[1],t[2]),(t[2],t[0])):
            if (g[a]>0)!=(g[b]>0): pairs.add((min(a,b),max(a,b)))
    pairs=sorted(pairs); A=np.array([p[0] for p in pairs]); B=np.array([p[1] for p in pairs]); lo=np.zeros(len(A)); hi=np.ones(len(A)); ga=g[A]
    for _ in range(14):
        m=(lo+hi)/2; q=G(v[A]*(1-m)[:,None]+v[B]*m[:,None]); same=(q>0)==(ga>0); lo=np.where(same,m,lo); hi=np.where(same,hi,m)
    m=(lo+hi)/2; new,nn=settle(v[A]*(1-m)[:,None]+v[B]*m[:,None],2)
    for i,p in enumerate(pairs): idx[p]=len(v)+i
    hull=[t for t in f[~mixed] if g[t[0]]<0]; glass=[t for t in f[~mixed] if g[t[0]]>0]; edge=[]
    for t in f[mixed]:
        k=[i for i in range(3) if (g[t[i]]>0)!=(g[t[(i+1)%3]]>0) and (g[t[i]]>0)!=(g[t[(i+2)%3]]>0)][0]
        a,b,c=t[k],t[(k+1)%3],t[(k+2)%3]; ab=idx[(min(a,b),max(a,b))]; ca=idx[(min(a,c),max(a,c))]
        one=[(a,ab,ca)]; two=[(ab,b,c),(ab,c,ca)]
        if g[a]>0: glass+=one; hull+=two; edge.append((ca,ab))
        else: hull+=one; glass+=two; edge.append((ab,ca))
    return np.concatenate([v,new]),np.concatenate([n,nn]),np.array(hull),np.array(glass),np.array(edge)
def mirror(v,n,f):
    m=len(v); seam=v[:,0]==0; o=np.arange(m)+m; o[seam]=np.flatnonzero(seam)
    return np.concatenate([v,v*[-1,1,1]]),np.concatenate([n,n*[-1,1,1]]),np.concatenate([f,o[f[:,::-1]]])
parts={}
def keep(name,v,n,f,c=None):
    u,i=np.unique(f,return_inverse=True); v=v[u]*K; n=n[u]; f=i.reshape(-1,3)
    parts[name]=dict(p=np.stack([v[:,0],v[:,2],-v[:,1]],1),n=np.stack([n[:,0],n[:,2],-n[:,1]],1),f=f,c=None if c is None else c[u]); print(name,len(v),len(f))
w,t=decimate(v,f,TARGET['near']); w,nn=settle(w); w,nn,hf,gf,edge=cut(w,nn,t)
keep('hull',*mirror(w,nn,hf)); keep('glass',*mirror(w,nn,gf))
# The edge of the glass: a dark seal that goes a hand's width in.
e=np.unique(edge); at={q:i for i,q in enumerate(e)}; ev=w[e]; en=nn[e]; deep=ev-en*.06
rv=np.concatenate([ev,deep]); rf=[]; E=len(e)
inward=np.zeros((E,3)); 
for a,b in edge:
    a,b=at[a],at[b]; rf+=[(a,b,b+E),(a,b+E,a+E)]; d=np.cross(ev[b]-ev[a],en[a]); inward[a]+=d; inward[b]+=d
inward/=np.maximum(np.linalg.norm(inward,axis=1,keepdims=True),1e-9); rn=np.concatenate([inward,inward]); rim=mirror(rv,rn,np.array(rf))
# The wall inside: the hull again, a hand's width in, as far as the room goes.
def liner(many):
    a,b=decimate(v,f,many); a,an=settle(a,3); back=s['wall']; m=(a[b][:,:,1].min(1)>back-.35)&(np.abs(a[b][:,:,0]).max(1)<4.5); b=b[m]
    a,an,h,_,_=cut(a,an,b); q=a-an*.07; m_=-an
    # The hull goes on into the wings; the room ends at a wall, which only leans out to the edge of the glass.
    lim=s['half']+.2+1.6*np.clip((G(a)+.32)/.32,0,1); far_=q[:,0]>lim; q[far_,0]=lim[far_]; m_[far_]=[-.96,0,.28]; return mirror(q,m_,h[:,::-1])
lin=liner(9000)
for name in('mid','far'):
    a,b=decimate(v,f,TARGET[name]); a,an=settle(a); keep(name,*mirror(a,an,b))

# Everything inside, legs and engines are put together from simple rounded pieces with a colour each. The fourth number is how much it shines.
C=lambda h,a=.35:np.array([int(h[i:i+2],16) for i in(1,3,5)]+[a*255])
P=bpy.ops.mesh; bag={'room':[], 'engine':[], 'legs':[]}; name_=['room']
def take(o,col):
    g=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); g.transform(o.matrix_world); g.calc_loop_triangles()
    cn=[q.vector[:] for q in g.corner_normals]; p=[];q=[]
    for t in g.loop_triangles:
        for l,i in zip(t.loops,t.vertices): p.append(g.vertices[i].co[:]); q.append(cn[l])
    bag[name_[0]].append((np.array(p),np.array(q),np.tile(col,(len(p),1)))); bpy.data.objects.remove(o)
def put(op,col,loc,scale,rot=(0,0,0),bevel=0,seg=3,**k):
    op(location=loc,rotation=rot,**k); o=bpy.context.object; o.scale=scale; bpy.context.view_layer.update()
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.shade_smooth()
    if bevel: m=o.modifiers.new('b','BEVEL'); m.width=bevel; m.segments=seg; m.limit_method='ANGLE'; o.modifiers.new('w','WEIGHTED_NORMAL')
    bpy.context.view_layer.update(); take(o,col)
cube=lambda col,loc,half,rot=(0,0,0),w=.03,seg=3:put(P.primitive_cube_add,col,loc,half,rot,w,seg)
ball=lambda col,loc,r,rot=(0,0,0):put(P.primitive_uv_sphere_add,col,loc,r,rot,segments=20,ring_count=12)
def limb(a,b,r,col,ends=True):
    a,b=Vector(a),Vector(b); d=b-a
    put(P.primitive_cylinder_add,col,(a+b)/2,(r,r,d.length/2),d.to_track_quat('Z','Y').to_euler(),vertices=16,end_fill_type='NOTHING' if ends else 'NGON')
    if ends:
        for q in(a,b): ball(col,q,(r,r,r))
SUIT,SKIN,HAIR,BOOT=C('#1d2836'),C('#a9765a',.5),C('#120d0b',.4),C('#111214')
SEAT,PAD,FRAME,DARK,STEEL,WALL,ORANGE=C('#4b3527',.3),C('#5d4331',.3),C('#2b2e33',.5),C('#131518',.4),C('#83878c',.75),C('#8d8f8e',.3),C('#c04a18',.4)
def person(x,y,z,sit=True):
    hip=.52 if sit else .93; by=-.13 if sit else 0
    limb((x,y+by*.3,z+hip+.08),(x,y+by,z+hip+.42),.135,SUIT); limb((x-.1,y+by,z+hip+.42),(x+.1,y+by,z+hip+.42),.095,SUIT); limb((x,y+by,z+hip+.5),(x,y+by+.01,z+hip+.6),.055,SKIN)
    ball(SKIN,(x,y+by+.03,z+hip+.725),(.075,.098,.12)); ball(HAIR,(x,y+by+.005,z+hip+.76),(.084,.105,.108)); ball(SKIN,(x,y+by+.128,z+hip+.71),(.013,.02,.022))
    for q in(-1,1):
        kn=(x+q*.1,y+.45,z+.5) if sit else (x+q*.09,y+.02,z+.5); ft=(x+q*.1,y+.5,z+.07) if sit else (x+q*.1,y,z+.07)
        limb((x+q*.09,y,z+hip),kn,.075,SUIT); limb(kn,ft,.055,SUIT); limb(ft,(ft[0],ft[1]+.13,ft[2]-.02),.045,BOOT)
        sh=(x+q*.21,y+by,z+hip+.42); el=(x+q*.25,y+by+.08,z+hip+.14); hd=(x+q*.16,y+.3,z+hip+.17); limb(sh,el,.045,SUIT); limb(el,hd,.037,SUIT); ball(SKIN,hd,(.04,.05,.03))
F0=s['floor']*K; hw=s['half']*K; back=s['wall']*K; sy=s['rows'][0][0]*K; store=s['store']*K
fx,fy=np.meshgrid(np.linspace(-hw+.1,hw-.1,15),np.linspace(back,sy,31)); fz=np.full_like(fx,F0); fp=np.stack([fx,fy,fz],-1)
bag['room'].append((np.stack([fp[:-1,:-1],fp[:-1,1:],fp[1:,1:],fp[:-1,:-1],fp[1:,1:],fp[1:,:-1]],2).reshape(-1,3),np.tile([0.,0,1],(14*30*6,1)),np.tile(WALL,(14*30*6,1)))); cube(WALL,(0,sy+.55,F0-.035),(hw*.55,.6,.03),w=.01)
for x in(-.32,.32): cube(STEEL,(x,(store+sy)/2,F0+.004),(.02,(sy-store)/2,.006),w=.004)
# The wall to the hold, with an open doorway, and racks and nets for whatever comes along.
top=1.62*K if which==0 else 1.6
for q in(-1,1): cube(WALL,(q*(hw*.5+.16),store,F0+top*.5),(hw*.5-.2,.025,top*.5),w=.02); cube(FRAME,(q*.38,store+.01,F0+top*.5),(.035,.045,top*.5),w=.015)
cube(WALL,(0,back,F0+.62),(hw*.8,.025,.6),w=.02)
for q in(-1,1):
    for z in(.32,.78,1.2 if which==0 else 1.05): cube(FRAME,(q*(hw-.42),(store+back)/2,F0+z),(.24,(store-back)/2-.12,.014),w=.008); cube(ORANGE,(q*(hw-.18),(store+back)/2,F0+z+.09),(.008,(store-back)/2-.14,.008),w=.003)
    for y in(store-.12,(store+back)/2,back+.12): cube(FRAME,(q*(hw-.18),y,F0+.62),(.018,.018,.62),w=.006)
    # Lockers along the walls of the cabin, under the windows.
    for i in range(3 if which==0 else 2):
        y=sy-.75*K-i*.86*K; cube(WALL,(q*(hw+.12),y,F0+.24),(.15,.36*K,.2),w=.03); cube(STEEL,(q*(hw-.035),y,F0+.33),(.006,.07,.012),w=.004)
for i,(ry,rx) in enumerate(s['rows']):
    for q in((-1,1) if rx else (1,)):
        x,y=q*rx*K,ry*K
        cube(PAD,(x,y+.1,F0+.36),(.235,.26,.055),w=.05,seg=4); cube(PAD,(x,y-.255,F0+.8),(.2,.05,.4),(-.1,0,0),w=.05,seg=4); cube(SEAT,(x,y-.3,F0+.8),(.24,.035,.42),(-.1,0,0),w=.035)
        for k in(-1,1): cube(SEAT,(x+k*.225,y-.215,F0+.86),(.032,.075,.27),(-.1,0,0),w=.03); cube(FRAME,(x+k*.265,y+.02,F0+.55),(.024,.19,.022),w=.02)
        cube(PAD,(x,y-.33,F0+1.3),(.125,.05,.1),w=.045,seg=4); cube(FRAME,(x,y+.05,F0+.16),(.07,.15,.15),w=.02); cube(FRAME,(x,y+.05,F0+.02),(.2,.24,.018),w=.012)
# What the pilot has in front: a low arch with screens, a stick at each hand.
px=.62*K if which==0 else 0
cube(DARK,(0,sy+1.0,F0+.6),(hw*.66,.17,.055),(.35,0,0),w=.05,seg=4); cube(FRAME,(0,sy+1.06,F0+.3),(.16,.09,.29),w=.04)
for q in(-1,1):
    for x in((-px,px) if px else (0,)): cube(FRAME,(x+q*.27,sy+.32,F0+.62),(.035,.06,.02),w=.015); limb((x+q*.27,sy+.36,F0+.62),(x+q*.265,sy+.38,F0+.72),.016,DARK)
crew='pilot'; bag[crew]=[]; name_[0]=crew
person(-px if px else 0,sy,F0)
name_[0]='room'
# Engines: a lip, a stack of rings burnt blue and brown by the heat, a cone, struts.
name_[0]='engine'
def lathe(ex,ey,ez,rx,rz,prof,col,seg=64):
    for sd in(-1,1):
        p=[];fs=[]
        for rr,yy in prof:
            for j in range(seg): a=2*math.pi*j/seg; p.append((sd*ex+math.cos(a)*rr*rx,ey+yy,ez+math.sin(a)*rr*rz))
        for i in range(len(prof)-1):
            for j in range(seg): k=(j+1)%seg; fs.append((i*seg+j,i*seg+k,(i+1)*seg+k,(i+1)*seg+j))
        g=bpy.data.meshes.new('l'); g.from_pydata(p,[],fs); g.shade_smooth(); g.set_sharp_from_angle(angle=.6); o=bpy.data.objects.new('l',g); S.collection.objects.link(o); bpy.context.view_layer.update(); take(o,col)
nozz=[]
for ex,ey,ez,r in s['engines']:
    rx,rz=r if isinstance(r,tuple) else (r,r); ex,ey,ez,rx,rz=[q*K for q in(ex,ey,ez,rx,rz)]; a=(ex,ey,ez,rx,rz)
    lathe(*a,[(1.01,.5),(1.0,.06),(.985,-.17),(.965,-.25),(.93,-.27),(.90,-.25)],C('#a6a9ad',.8)); lathe(*a,[(.90,-.25),(.885,-.1),(.87,.0)],C('#6d5a50',.75)); lathe(*a,[(.87,.0),(.85,.03),(.83,.16),(.80,.2),(.79,.34),(.75,.38)],C('#3f4654',.75)); lathe(*a,[(.75,.38),(.74,.46)],C('#7d4a2c',.7))
    lathe(*a,[(.56,.42),(.555,.05),(.54,-.03),(.51,-.04),(.495,.0),(.48,.42)],C('#5c6472',.75)); lathe(*a,[(.25,.42),(.235,.2),(.17,.02),(.08,-.09),(0.,-.12)],C('#4b3a34',.7))
    for sd in(-1,1):
        for j in range(6): t=math.pi*2*(j+.5)/6; cube(C('#33373e',.6),(sd*ex+math.cos(t)*rx*.51,ey+.3,ez+math.sin(t)*rz*.51),(math.hypot(math.cos(t)*rx,math.sin(t)*rz)*.27,.09,.012),(0,-t if abs(rx-rz)<.01 else -math.atan2(math.sin(t)*rz,math.cos(t)*rx),0),w=.006,seg=1)
    nozz.append([ex,ez,-(ey-.2),rx*.75,rz*.75,-(ey+.40)])
# Three legs, folded away in flight.
name_[0]='legs'
bottom=v[:,2].min()*K; ground=bottom-.42
for x,y in([(0,3.1),(-1.75,-2.9),(1.75,-2.9)] if which==0 else [(0,2.9),(-1.55,-2.2),(1.55,-2.2)]):
    x,y=x*K,y*K; k=np.argmin(np.hypot(v[:,0]*K-x,v[:,1]*K-y)+(n[:,2]>0)*9); up=v[k,2]*K
    limb((x,y,up+.12),(x,y-.06,ground+.12),.06,STEEL,False); limb((x,y,up+.2),(x,y,(up+ground)/2),.085,FRAME,False); limb((x,y-.36,up+.12),(x,y-.05,(up+ground)/2+.02),.03,STEEL); cube(DARK,(x,y-.06,ground+.05),(.14,.24,.05),w=.045); cube(FRAME,(x,y-.06,ground+.12),(.07,.12,.04),w=.03)
rv,rn,rf=rim; lv,ln,lf=lin
bag['room'].append(((rv*K)[rf].reshape(-1,3),rn[rf].reshape(-1,3),np.tile(C('#0b0c0e',.45),(rf.size,1)))); bag['room'].append(((lv*K)[lf].reshape(-1,3),ln[lf].reshape(-1,3),np.tile(C('#77797a',.3),(lf.size,1))))
# The wall at the back of the hold: as wide as the hull is there.
gx,gz=np.meshgrid(np.linspace(-1.9,1.9,96),np.linspace(-1.2,1.8,76)); by=np.full_like(gx,s['wall']-.02); inn=D((gx,by,gz))<-.05
cell_=inn[:-1,:-1]&inn[1:,:-1]&inn[:-1,1:]&inn[1:,1:]; I,J=np.nonzero(cell_); at_=lambda i,j:np.stack([gx[i,j],by[i,j],gz[i,j]],1)*K
A,B,Cc,E_=at_(I,J),at_(I,J+1),at_(I+1,J+1),at_(I+1,J); wp=np.stack([A,Cc,B,A,E_,Cc],1).reshape(-1,3)
bag['room'].append((wp,np.tile([0.,1,0],(len(wp),1)),np.tile(WALL,(len(wp),1))))
for name,L in bag.items():
    p,q,c=[np.concatenate([l[i] for l in L]) for i in range(3)]
    if name in('room','pilot'):
        # Nothing of the room comes through the hull.
        r=p/K; out_=0
        for _ in range(6):
            dd=D(T(r)); bad=dd>-.035; out_=max(out_,int(bad.sum()))
            if not bad.any(): break
            g=grad(D,T(r[bad])); r[bad]-=(dd[bad]+.04)[:,None]*g/((g*g).sum(1,keepdims=True)+1e-3)
        p=r*K; print(name,'pushed in',out_)
    k=np.round(np.concatenate([p*2000,q*200,c],1)).astype(np.int64); _,first,inv=np.unique(k,axis=0,return_index=True,return_inverse=True); f_=inv.reshape(-1,3)
    f_=f_[(f_[:,0]!=f_[:,1])&(f_[:,1]!=f_[:,2])&(f_[:,0]!=f_[:,2])]
    keep(name,p[first]/K,q[first],f_,c[first])
allp=np.concatenate([q['p'] for q in parts.values()]); reach=float(np.abs(allp).max()); head={'reach':reach,'scale':K,'nozzles':nozz,'ground':ground,'parts':{}}; blob=b''
def add(a):
    global blob
    while len(blob)%4: blob+=b'\0'
    at=len(blob); blob+=a.tobytes(); return at
for name,q in parts.items():
    m=len(q['p']); w4=lambda a:np.concatenate([np.round(a*32767),np.zeros((m,1))],1).astype('<i2')
    wide=m>65535; head['parts'][name]=dict(verts=m,count=int(q['f'].size),wide=wide,p=add(w4(q['p']/reach)),n=add(w4(q['n'])),i=add(q['f'].astype('<u4' if wide else '<u2')),**({} if q['c'] is None else {'c':add(q['c'].clip(0,255).astype(np.uint8))}))
j=json.dumps(head,separators=(',',':')).encode(); j+=b' '*(-len(j)%4); open(out,'wb').write(len(j).to_bytes(4,'little')+j+blob); print(out,(len(blob)+len(j))//1024,'KB',nozz,ground)
