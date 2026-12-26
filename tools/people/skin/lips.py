"""
How the lips of the scanned man (CC BY 3.0) differ in shape from those of Human Lab's average face, for faces/men.js.
python skin/lips.py head.json real/      (after fit.py; `real/` holds its fit.bin and scan.bin)
Both mouths are shut. The skin round the lips is laid on each other first, so only the lips are left. Points at the same
place move the same way, which keeps the lips closing.
"""
import json, sys
import numpy as np
from scipy.spatial import cKDTree
H=json.load(open(sys.argv[1])); R=sys.argv[2].rstrip('/')+'/'
P=np.array(H['rp'],'f8').reshape(-1,3)
fit=np.fromfile(R+'fit.bin','f4').reshape(-1,3); print(P.shape,fit.shape)
b=open(R+'scan.bin','rb').read(); n,m=np.frombuffer(b,'u4',2); S=np.frombuffer(b,'f4',n*3,8).reshape(-1,3).astype('f8'); uv=np.frombuffer(b,'f4',n*2,8+n*12).reshape(-1,2); tri=np.frombuffer(b,'u2',m,8+n*20).reshape(-1,3)
# scan point for each uv
A,B,C=uv[tri[:,0]],uv[tri[:,1]],uv[tri[:,2]]; T=cKDTree((A+B+C)/3)
def at(q):
    out=np.full((len(q),3),np.nan)
    d,I=T.query(q,k=24)
    for i,(p,c) in enumerate(zip(q,I)):
        a,b_,c_=A[c],B[c],C[c]; v0=b_-a; v1=c_-a; v2=p-a
        den=v0[:,0]*v1[:,1]-v1[:,0]*v0[:,1]+1e-20; u=(v2[:,0]*v1[:,1]-v1[:,0]*v2[:,1])/den; w=(v0[:,0]*v2[:,1]-v2[:,0]*v0[:,1])/den
        s=np.minimum(np.minimum(u,w),1-u-w); j=s.argmax()
        if s[j]>-.02: t=tri[c[j]]; out[i]=(1-u[j]-w[j])*S[t[0]]+u[j]*S[t[1]]+w[j]*S[t[2]]
    return out
x,y,z=P.T
reg=np.where((abs(x)<5)&(y>151.5)&(y<160)&(z>8)&(fit[:,2]>.8))[0]
q=fit[reg,:2].copy(); q[:,1]=1-q[:,1]; s=at(q); ok=~np.isnan(s[:,0]); a=P[reg][ok]; s=s[ok]
e2=np.sqrt((a[:,0]/2.7)**2+((a[:,1]-156.4)/1.6)**2)
ring=(e2>1.05)&(e2<1.55)
ma,ms=a[ring].mean(0),s[ring].mean(0); U,D,Vt=np.linalg.svd((s[ring]-ms).T@(a[ring]-ma)); r=U@np.diag([1,1,np.sign(np.linalg.det(U@Vt))])@Vt; k=D.sum()/((s[ring]-ms)**2).sum()
f=(s-ms)@r*k+ma; d=f-a; e=np.linalg.norm(d,axis=1); print(k,e[ring].mean(),e[~ring&(e2<1)].mean(), (a[ring][:,1]<155).mean())
# what bends the ring only is face, not lips: take away a smooth (quadratic) fit of the ring
X=lambda p:np.c_[np.ones(len(p)),p[:,0]/3,(p[:,1]-156.4)/2,(p[:,0]/3)**2,(p[:,0]/3)*(p[:,1]-156.4)/2,((p[:,1]-156.4)/2)**2]
co=np.linalg.lstsq(X(a[ring]),d[ring],rcond=None)[0]; d=d-X(a)@co; print('ring left',np.linalg.norm(d[ring],axis=1).mean())
fld=np.array(H['fld'],'f4').reshape(-1,4)
# a smooth field over place, the same for both lips where they touch
wet=fld[reg][ok][:,3]; good=wet<.3; src=a[good]; ds=d[good]
near=np.where((abs(x)<5.5)&(y>151)&(y<161)&(z>7))[0]; out=np.zeros_like(P)
t=cKDTree(src); dd,I=t.query(P[near],k=40); w=np.exp(-dd**2/(2*.22**2))+1e-9; v=(ds[I]*w[...,None]).sum(1)/w.sum(1)[:,None]
ee=np.sqrt((x[near]/2.9)**2+((y[near]-156.4)/1.7)**2); fade=1-np.clip((ee-.95)/.6,0,1); fade=fade*fade*(3-2*fade)
# inside the mouth it dies away
fade*=np.exp(-np.clip(dd[:,0]-.15,0,None)/.5)
out[near]=v*fade[:,None]; print('max',np.linalg.norm(out,axis=1).max())
out.astype('f4').tofile(R+'lips.bin')
