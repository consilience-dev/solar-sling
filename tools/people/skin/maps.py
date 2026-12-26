"""
Fits the scanned head of Lee Perry-Smith (CC BY 3.0) to the runner's, and makes the pictures that real.js draws on him.
python skin/maps.py SCAN_FOLDER head.json OUT_FOLDER
SCAN_FOLDER holds LeePerrySmith.glb, col4k.jpg (4096 colour), Infinite-Level_02_Disp_NoSmoothUV-4096.jpg and Map-SPEC.jpg.
head.json holds the runner's resting head with shut eyes: cur, nrm, rp, tri. None of these files are in this repository.
Run it after fit.py. It takes red spots off, darkens the beard, and packs the scan itself for scan.js.
"""
import sys

SCAN, HEAD, OUT = [a.rstrip("/") for a in sys.argv[1:4]]
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G, zoom, binary_dilation
S = SCAN + '/'; O = OUT + '/'
c=np.asarray(Image.open(S+'col4k.jpg').convert('RGB')).astype('f4')/255
lum=c.mean(2)
# red spots: much redder than their surroundings, not on the lips
red=c[...,0]-c[...,1]; bg=G(red,40); y,x=np.mgrid[0:4096,0:4096].astype('f4')/4096
lips=(abs(x-.51)<.075)&(abs(y-.4633)<.045)
eyes=(y>.24)&(y<.36)&(abs(x-.5)<.2)
m=((red-bg)>.05)&(G(red,2)-bg>.04)&~lips&~eyes; m=binary_dilation(m,iterations=9); w=G(m.astype('f4'),4)[...,None].clip(0,1); k=1-m.astype('f4')
s=9; den=G(k,s)+1e-4; fill=np.stack([G(c[...,i]*k,s)/den for i in range(3)],2); far=np.stack([G(c[...,i]*k,40)/(G(k,40)+1e-4) for i in range(3)],2); fill=np.where((den>.02)[...,None],fill,far)
# grain from a neighbouring place so that the patch isn't smooth
gr=(lum-G(lum,6)); gr=np.roll(gr,60,1)[...,None]; c=c*(1-w)+(fill+gr)*w; print('spots',m.mean())
hp1=lum-G(lum,7); beard=np.clip((y-.40)/.03,0,1)*np.clip((.66-y)/.06,0,1)*(1-G(lips.astype('f4'),12)); d1=np.clip(-hp1-.01,0,.2)*beard; 
# His own patchy stubble goes: the page draws a beard shadow of its own.
Image.fromarray(((c+1.05*d1[...,None]*c/np.maximum(c.mean(2,keepdims=True),.05)).clip(0,1)*255).astype('u1')).save(O+'skin.jpg',quality=90,subsampling=0)
h=np.asarray(Image.open(S+'Infinite-Level_02_Disp_NoSmoothUV-4096.jpg').convert('L')).astype('f4')
hp=h-G(h,14); hp=G(hp,.7); print('hp',np.percentile(hp,[1,10,50,90,99]))
Image.fromarray((128+hp*(1-.4*beard)*8).clip(0,255).astype('u1')).save(O+'relief.jpg',quality=92)
sp=np.asarray(Image.open(S+'Map-SPEC.jpg').convert('L')); Image.fromarray(sp).save(O+'shine.jpg',quality=92)
D=np.load(O + 'fit.npz'); uv=D['uv']; d=D['dist']; print(uv.min(0),uv.max(0))
import json; H=json.load(open(HEAD)); tri=np.array(H['tri']).reshape(-1,3)
w=np.clip((.45-d)/.25,0,1); 
sp=np.linalg.norm(uv[tri]-uv[tri].mean(1,keepdims=True),axis=2).max(1); bad=np.unique(tri[sp>.05]); w[bad]=0; print('off',(w<.5).mean())
np.concatenate([uv.astype('f4'),w[:,None].astype('f4')],1).astype('f4').tofile(O+'fit.bin')

# The scanned man himself.
import struct

d = open(S + "LeePerrySmith.glb", "rb").read()
n = struct.unpack("<I", d[12:16])[0]
j = json.loads(d[20 : 20 + n])


def acc(i, t, c):
    a = j["accessors"][i]
    b = j["bufferViews"][a["bufferView"]]
    return np.frombuffer(d, t, a["count"] * c, 28 + n + b.get("byteOffset", 0))


A = j["meshes"][0]["primitives"][0]["attributes"]
P, U, tri = acc(A["POSITION"], "<f4", 3), acc(A["TEXCOORD_0"], "<f4", 2), acc(0, "<u2", 1)
with open(O + "scan.bin", "wb") as f:
    f.write(np.array([len(P) // 3, len(tri)], "<u4").tobytes() + P.tobytes() + U.tobytes() + tri.tobytes())
Image.open(S + "col4k.jpg").convert("RGB").save(O + "scan.jpg", quality=88, subsampling=0)
