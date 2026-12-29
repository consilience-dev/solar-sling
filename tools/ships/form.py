"""Ship shapes as smooth fields: x is to the side, y forward, z up, in metres. d < 0 is inside."""
import numpy as np
from scipy.interpolate import CubicSpline
from skimage.measure import marching_cubes

def spl(*p):
    p=sorted(p); a=np.array(p,float)
    c=CubicSpline(a[:,0],a[:,1],bc_type='natural')
    lo,hi=a[0,0],a[-1,0]
    # Past its ends it runs on without a kink, and levels off.
    sl,sh=float(c(lo,1)),float(c(hi,1)); ease=lambda t,v:v*.45*np.tanh(t/(np.abs(v)*.45+1e-6)) 
    el,eh=max(abs(float(c(lo))),.08),max(abs(float(c(hi))),.08)
    return lambda q: (c(np.clip(q,lo,hi))+ease(sl*np.minimum(q-lo,0),el)+ease(sh*np.maximum(q-hi,0),eh)).astype(np.float32)

def smin(k,*ds):
    m=ds[0]
    for d in ds[1:]:
        h=np.minimum(m,d); m=h-k*np.log1p(np.exp(-np.minimum(np.abs(m-d)/k,40)))
    return m
def smax(k,*ds): return -smin(k,*[-d for d in ds])
def spow(v,a): return np.sign(v)*np.abs(v)**a
def step(a,b,x):
    t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)

def loft(p,a,b,wide,top,low,mid=lambda y:0*y,side=0.,sharp=(.5,.5),n=2.3,off=None):
    """A body from y=a (tail) to y=b (nose). wide/top/low: half sizes before the ends are rounded. sharp: .5 round, 1 pointed."""
    x,y,z=p
    u=2*(y-a)/(b-a)-1
    X=x-side-(off(y) if off else 0); Z=z-mid(y)
    h=np.where(Z>0,top(y),low(y))
    r=(np.abs(X/wide(y))**n+np.abs(Z/h)**n)**(2/n)
    if sharp[0]<.5: # A blunt tail that has no kink where it ends.
        m={.18:7.6,.3:4.4}[sharp[0]]; P=1-np.where(u<0,np.abs(u)**m,np.abs(u)**1.7)
    else:
        P=spow(1-u,2*sharp[1])*spow(1+u,2*sharp[0])
        P=np.where(u>1,-(u-1)*2**(2*sharp[0]) if sharp[1]==.5 else -(u-1)*2,np.where(u<-1,(u+1)*2**(2*sharp[1]),P))
    return r-P

def wing(p,root,tip,yc,chord,thick,zc,n=2.,end=.5):
    """A wing from |x|=root to tip; yc, chord, thick, zc are functions of |x|."""
    x,y,z=p; x=np.abs(x)
    u=np.clip((x-root)/(tip-root),0,None)
    P=np.where(u<1,np.abs(1-u**3)**(2*end),-(u-1)*2)
    return np.abs((y-yc(x))/chord(x))**3+((z-zc(x))/np.maximum(thick(x),.07))**2-P

def dist(f,p,e=.01,fat=0.):
    """First-order distance of a raw field."""
    x,y,z=p; v=f(p)
    gx=(f((x+e,y,z))-f((x-e,y,z)))/(2*e); gy=(f((x,y+e,z))-f((x,y-e,z)))/(2*e); gz=(f((x,y,z+e))-f((x,y,z-e)))/(2*e)
    return v/np.sqrt(gx*gx+gy*gy+gz*gz+.35)-fat

def grad(f,p,e=.004):
    x,y,z=p
    return np.stack([f((x+e,y,z))-f((x-e,y,z)),f((x,y+e,z))-f((x,y-e,z)),f((x,y,z+e))-f((x,y,z-e))],-1)/(2*e)

def mesh(d,box,cell,block=16):
    """Fine cells only where the surface is. A plane of the grid lies on x=0, so the mirrored half joins cleanly."""
    (x0,x1),(y0,y1),(z0,z1)=box; b=block
    lo=np.array([-b*cell,y0,z0]); nb=np.ceil((np.array([x1,y1,z1])-lo)/(b*cell)).astype(int)
    from scipy.ndimage import maximum_filter,minimum_filter
    h=b//4; c=[lo[i]+(np.arange(nb[i]*4)+.5)*h*cell for i in range(3)]
    q=d([v.astype(np.float32) for v in np.meshgrid(*c,indexing='ij')])
    near=(maximum_filter(q,3)>0)&(minimum_filter(q,3)<=0)|(np.abs(q)<h*cell)
    near=near.reshape(nb[0],4,nb[1],4,nb[2],4).any((1,3,5)); mid=q[2::4,2::4,2::4]
    vol=np.repeat(np.repeat(np.repeat(np.where(mid>0,1.,-1.),b,0),b,1),b,2).astype(np.float32)
    vol=np.pad(vol,((0,1),)*3,mode='edge')
    I=np.argwhere(near); r=np.arange(b+1)
    for s in range(0,len(I),64):
        B=I[s:s+64]; idx=[(B[:,i,None]*b+r) for i in range(3)]
        g=np.broadcast_arrays(idx[0][:,:,None,None],idx[1][:,None,:,None],idx[2][:,None,None,:])
        vol[g[0],g[1],g[2]]=d([(lo[i]+g[i]*cell).astype(np.float32) for i in range(3)])
    v,f,_,_=marching_cubes(vol,0.); keep=v[f][:,:,0].mean(1)>b; f=f[keep]
    u,inv=np.unique(f,return_inverse=True); v=v[u].astype(np.float64); f=inv.reshape(-1,3); seam=v[:,0]<b+1e-3; v=v*cell+lo
    D=lambda p:d(p).astype(np.float64)
    for _ in range(4):
        p=(v[:,0],v[:,1],v[:,2]); g=grad(D,p); g[seam,0]=0; q=(g*g).sum(1)+1e-3
        s=(D(p)/q)[:,None]*g; l=np.linalg.norm(s,axis=1,keepdims=True); v-=s*np.minimum(1,cell*.5/np.maximum(l,1e-9))
    v[seam,0]=0
    g=grad(D,(v[:,0],v[:,1],v[:,2])); g[seam,0]=0; nr=g/np.maximum(np.linalg.norm(g,axis=1,keepdims=True),1e-9)
    if np.einsum('ij,ij->i',np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]),nr[f[:,0]]).mean()<0: f=f[:,::-1]
    m=len(v); other=np.arange(m)+m; other[seam]=np.flatnonzero(seam)
    F=np.concatenate([f,other[f[:,::-1]]])
    return np.concatenate([v,v*[-1,1,1]]),np.concatenate([nr,nr*[-1,1,1]]),F
