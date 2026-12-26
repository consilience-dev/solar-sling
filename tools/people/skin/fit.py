"""
Fits the scanned head of Lee Perry-Smith (CC BY 3.0) to the runner's, and makes the pictures that real.js draws on him.
python skin/fit.py SCAN_FOLDER head.json OUT_FOLDER
SCAN_FOLDER holds LeePerrySmith.glb, col4k.jpg (4096 colour), Infinite-Level_02_Disp_NoSmoothUV-4096.jpg and Map-SPEC.jpg.
head.json holds the runner's resting head with shut eyes: cur, nrm, rp, tri. None of these files are in this repository.
Marks on both faces give a first smooth warp, then the scan is drawn to the nearest skin eight times, ever more finely.
"""
import sys

SCAN, HEAD, OUT = [a.rstrip("/") for a in sys.argv[1:4]]
import json,struct,numpy as np
from PIL import Image,ImageDraw
Image.MAX_IMAGE_PIXELS=None
d=open(SCAN + '/LeePerrySmith.glb','rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n]); o=28+n
def acc(i,t,c):
    a=j['accessors'][i]; b=j['bufferViews'][a['bufferView']]; return np.frombuffer(d,t,a['count']*c,o+b.get('byteOffset',0)).reshape(-1,c)
A=j['meshes'][0]['primitives'][0]['attributes']
SP=acc(A['POSITION'],'<f4',3).astype(float)*4.55*1.24+np.array([.55,153.6,1.]); SU=acc(A['TEXCOORD_0'],'<f4',2).astype(float); SU=np.c_[SU[:,0],1-SU[:,1]]; ST=acc(0,'<u2',1).reshape(-1,3).astype(int)
H=json.load(open(HEAD)); HC=np.array(H['cur']).reshape(-1,3); HT=np.array(H['tri']).reshape(-1,3); RP=np.array(H['rp']).reshape(-1,3)
def raster(P,TR,view,box,ppc):
    """view: function to (x,y,depth). returns tri id and bary images"""
    V=view(P); x0,y0,x1,y1=box; W,Hh=int((x1-x0)*ppc),int((y1-y0)*ppc)
    X=(V[:,0]-x0)*ppc; Y=(y1-V[:,1])*ppc; Z=V[:,2]
    zb=np.full((Hh,W),-1e9); ti=np.full((Hh,W),-1); bc=np.zeros((Hh,W,3))
    for k,t in enumerate(TR):
        xs,ys=X[t],Y[t]; a0,a1=int(max(0,np.floor(xs.min()))),int(min(W-1,np.ceil(xs.max()))); b0,b1=int(max(0,np.floor(ys.min()))),int(min(Hh-1,np.ceil(ys.max())))
        if a1<a0 or b1<b0: continue
        D=(xs[1]-xs[0])*(ys[2]-ys[0])-(xs[2]-xs[0])*(ys[1]-ys[0])
        if abs(D)<1e-9: continue
        gx,gy=np.meshgrid(np.arange(a0,a1+1)+.5,np.arange(b0,b1+1)+.5)
        u=((gx-xs[0])*(ys[2]-ys[0])-(xs[2]-xs[0])*(gy-ys[0]))/D; v=((xs[1]-xs[0])*(gy-ys[0])-(gx-xs[0])*(ys[1]-ys[0]))/D; w=1-u-v
        m=(u>=-1e-4)&(v>=-1e-4)&(w>=-1e-4)
        if not m.any(): continue
        z=w*Z[t[0]]+u*Z[t[1]]+v*Z[t[2]]; s=zb[b0:b1+1,a0:a1+1]; m&=z>s
        s[m]=z[m]; ti[b0:b1+1,a0:a1+1][m]=k; q=bc[b0:b1+1,a0:a1+1]; q[m]=np.stack([w,u,v],-1)[m]
    return ti,bc
def normals(P,T):
    f=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]); n=np.zeros_like(P)
    for i in range(3): np.add.at(n,T[:,i],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
front=lambda P:P; side=lambda P:np.c_[-P[:,2],P[:,1],P[:,0]]

from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
F=[((-1.8,163.2),(-1.65,162.15)),((-5.1,162.8),(-4.4,161.85)),((-4,162.6),(-3.1,161.8)),((1.75,163.15),(1.65,162.15)),((4.95,162.85),(4.4,161.85)),((3.9,162.65),(3.1,161.9)),
((-2.05,159.4),(-1.9,158.6)),((1.82,159.4),(1.9,158.6)),((-1.5,158.6),(-1.45,157.95)),((1.5,158.6),(1.5,157.9)),((0,158.45),(.1,157.65)),((-.35,164),(-.15,163.3)),
((-2.5,155.95),(-2.6,155.1)),((2.55,155.95),(2.7,155.05)),((.05,156.15),(0,155.5)),((.05,156.8),(0,156.3)),((-.5,156.93),(-.55,156.4)),((.5,156.93),(.6,156.4)),((-1.5,156.45),(-1.6,155.95)),((1.6,156.45),(1.7,155.9)),
((0,155.35),(0,154.45)),((-1.3,155.5),(-1.5,154.55)),((1.4,155.5),(1.5,154.55)),((0,154.7),(0,153.9)),((0,153.3),(0,152.4)),((0,151.7),(0,150.8)),
((-1.2,164.65),(-1.3,163.95)),((-3,165.05),(-3,164.42)),((-4.5,165.1),(-4.3,164.66)),((-6,164.5),(-5.75,164.35)),((.9,164.8),(1.3,163.95)),((2.7,165),(3,164.42)),((4.2,165),(4.3,164.66)),((5.7,164.3),(5.75,164.35)),((0,168.5),(0,168)),((-5,157),(-5,156.3)),((5,157),(5,156.3)),((-4,160.5),(-3.8,159.8)),((4,160.5),(3.8,159.8))]
E=[((1.75,164.1),(1.55,162.95)),((2.9,157.3),(3.4,157.7)),((-.2,161.5),(.2,161.5)),((3.2,160.6),(3.4,160.1)),((7,162.8),(7,162.2)),((6,154),(6.4,153)),((3,167),(3,166.5))]
def cast(P,T,view,pts):
    V=view(P); out=[]; a,b,c=V[T[:,0]],V[T[:,1]],V[T[:,2]]; D=(b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(c[:,0]-a[:,0])*(b[:,1]-a[:,1]); D[abs(D)<1e-9]=1e-9
    for x,y in pts:
        u=((x-a[:,0])*(c[:,1]-a[:,1])-(c[:,0]-a[:,0])*(y-a[:,1]))/D; v=((b[:,0]-a[:,0])*(y-a[:,1])-(x-a[:,0])*(b[:,1]-a[:,1]))/D; m=(u>=-.001)&(v>=-.001)&(u+v<=1.001)
        k=np.where(m)[0]; z=(1-u[k]-v[k])*a[k,2]+u[k]*b[k,2]+v[k]*c[k,2]; q=k[z.argmax()]; w=[1-u[q]-v[q],u[q],v[q]]; out.append(sum(w[i]*P[T[q,i]] for i in range(3)))
    return np.array(out)
def tip(P,y0,y1): k=np.where((abs(P[:,0])<1.2)&(P[:,1]>y0)&(P[:,1]<y1))[0]; return P[k[P[k,2].argmax()]]
s=[cast(SP,ST,front,[a for a,b in F]),[tip(SP,158,162)]]; h=[cast(HC,HT,front,[b for a,b in F]),[tip(HC,157,161)]]
for sg in (1,-1):
    vw=lambda P,sg=sg:np.c_[P[:,2],P[:,1],sg*P[:,0]]
    s.append(cast(SP,ST,vw,[a for a,b in E])); h.append(cast(HC,HT,vw,[b for a,b in E]))
s=np.vstack(s); h=np.vstack(h)
W=RBFInterpolator(s,h,kernel='thin_plate_spline',smoothing=.02)(SP); print('landmark res',np.abs(RBFInterpolator(s,h,kernel='thin_plate_spline',smoothing=.02)(s)-h).max())
HN=np.array(H['nrm']).reshape(-1,3)
use=(HC[:,1]>144)&(HC[:,2]>-2)
rng=np.random.default_rng(1); K=60; b=rng.dirichlet([1,1,1],(len(ST),K)); 
big=np.linalg.norm(np.cross(W[ST[:,1]]-W[ST[:,0]],W[ST[:,2]]-W[ST[:,0]]),axis=1)/2
UVs=(SU[ST][:,None]*b[...,None]).sum(2).reshape(-1,2)
good=(W[ST].mean(1)[:,1]>140)&(W[ST].mean(1)[:,2]>-5); vis=np.zeros(len(ST),bool)
for ay in (0,40,-40,80,-80):
  for ax in (0,35,-35):
    a,c=np.radians([ay,ax]); Ry=np.array([[np.cos(a),0,-np.sin(a)],[0,1,0],[np.sin(a),0,np.cos(a)]]); Rx=np.array([[1,0,0],[0,np.cos(c),-np.sin(c)],[0,np.sin(c),np.cos(c)]]); M=Rx@Ry; ctr=np.array([0,158,3]); ti,_=raster(SP-ctr,ST,lambda P:P@M.T,(-14,-14,14,14),30); vis[np.unique(ti[ti>=0])]=1
red=np.zeros(len(ST),bool); mu=SU[ST].mean(1)
for cx in (.04,.96): red|=np.hypot(mu[:,0]-cx,mu[:,1]-.03)<.045
for cx in (.455,.55): red|=np.hypot(mu[:,0]-cx,mu[:,1]-.299)<.009
good&=vis&~red
gm=np.repeat(good,K); print('tris',good.sum())
def dense(W):
    N=normals(W,ST); p=(W[ST][:,None]*b[...,None]).sum(2).reshape(-1,3); n=(N[ST][:,None]*b[...,None]).sum(2).reshape(-1,3); return p,n
hv=HC[use]; hn=HN[use]
for it,(sig,wn) in enumerate([(2.5,1.5),(2,1.2),(1.5,1),(1.1,.8),(.8,.8),(.6,.6),(.45,.6),(.35,.5)]):
    p,n=dense(W); t=cKDTree(np.c_[p,n*wn][gm]); d,i=t.query(np.c_[hv,hn*wn]); r=hv-p[gm][i]; ok=(np.linalg.norm(r,axis=1)<1.2)&((n[gm][i]*hn).sum(1)>.5)
    print(it,'mean dist',np.linalg.norm(r,axis=1)[ok].mean().round(3),ok.mean().round(3))
    # smooth the residual and move the scan by it
    ht=cKDTree(hv[ok]); dd,ii=ht.query(W,k=60); w=np.exp(-(dd/sig)**2)+1e-12; mv=(r[ok][ii]*w[...,None]).sum(1)/w.sum(1)[:,None]*np.exp(-(dd[:,0]/2.)**2)[:,None]; W=W+mv
p,n=dense(W); t=cKDTree(np.c_[p,n*.5][gm]); d,i=t.query(np.c_[HC,HN*.5],k=6); U=UVs[gm]; w=1/(d+.01)**2
far=np.abs(U[i]-U[i[:,0]][:,None]).max(2)>.02; w[far]=0; uv=(U[i]*w[...,None]).sum(1)/w.sum(1)[:,None]
dist=np.linalg.norm(p[gm][i[:,0]]-HC,axis=1)
np.savez(OUT + '/fit.npz',uv=uv,dist=dist,W=W)
