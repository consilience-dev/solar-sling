"""Three shapes. Each gives d (the hull), marks (fields: glass, belly, accent; lines l0..), engines and seats."""
import numpy as np
from form import *
C=lambda v:(lambda q:np.full_like(q,v))
def pane(y,z,cy,cz,w,h,r):
    qx=np.abs(y-cy)-(w/2-r); qz=np.abs(z-cz)-(h/2-r)
    return -(np.hypot(np.maximum(qx,0),np.maximum(qz,0))+np.minimum(np.maximum(qx,qz),0)-r)
only=lambda l,where:l*(1+300*where)

def drop():
    """1: one drop of metal, blunt and round, with an engine in each shoulder."""
    body=lambda p:loft(p,-5.0,5.1,spl((-5.,.55),(-2.5,1.25),(1.2,1.6),(3.4,1.55),(5.1,1.45)),
        spl((-5.,.5),(-2.5,1.08),(1.,1.52),(3.2,1.3),(5.1,1.05)),spl((-5.,.4),(-1,.98),(3,1.05),(5.1,.95)),
        spl((-5.,.42),(-1,.05),(3,-.08),(5.1,-.22)),sharp=(.5,.54),n=2.2)
    pod=lambda p:loft((np.abs(p[0]),p[1],p[2]),-5.3,2.2,spl((-5.3,.86),(-3,.84),(0,.66),(2.2,.4),(3.7,.3)),spl((-5.3,.84),(-3,.82),(0,.62),(2.2,.35),(3.7,.28)),spl((-5.3,.84),(-3,.8),(0,.62),(2.2,.35),(3.7,.28)),
        spl((-5.3,.14),(-2,.1),(2.2,.0),(3.7,-.03)),side=0,off=spl((-5.3,1.74),(-3,1.74),(0,1.45),(2.2,.95),(3.7,.7)),sharp=(.18,.5),n=2.05)
    fin=lambda p:wing(p,1.6,3.5,spl((1.6,-2.8),(3.5,-4.35),(4.1,-4.9)),spl((1.6,1.45),(3.5,.6),(4.1,.5)),spl((1.6,.17),(3.5,.09),(4.1,.08)),spl((1.6,.3),(2.6,.6),(3.5,1.3),(4.1,1.85)))
    eng=[(1.74,-4.95,.135,.62)]
    def d(p):
        a=smin(.22,dist(body,p),dist(pod,p)); a=smin(.13,a,dist(fin,p)); return bores(a,p,eng)
    waist=spl((-6,-.2),(-2,-.44),(2,-.42),(5.1,-.3))
    def marks(p):
        x,y,z=p
        lo=spl((-1.2,.5),(-.6,.46),(1.,.4),(3,.2),(4.2,.0),(5.,-.1))(y); hi=spl((-1.2,.9),(-.6,1.),(1.,1.12),(2.4,1.16),(4.5,1.3))(y)
        g=smin(.06,z-lo,hi-z,(y+.85+(z-.7)*.5)*.9)
        return dict(glass=g,belly=waist(y)-z,accent=.05-np.abs(z-waist(y)-.13),
            l0=y-(1.75+(z-.7)*-.35),p1=y-(.45+(z-.7)*-.35),l1=y+2.45,l2=y+3.2,l3=pane(y,z,-1.62,.3,.86,1.5,.28),l4=y+4.1,l5=only(np.abs(x)-.45,step(.5,1.,y)))
    return dict(d=d,marks=marks,box=((0,3.75),(-5.6,5.4),(-1.5,2)),engines=eng,S=1.15,floor=-.62,rows=[(2.,.62),(1.15,.62),(.3,.62),(-.55,.62)],stand=(-1.4,0),wall=-3.35,half=1.1,store=-2.05,lens=dict(front=78,side=76,back=78),name='drop',pillar=.055)

def manta():
    """2: body and wing in one, like a ray: flat and wide, tips that curl up, the engines in its back edge."""
    lead=spl((0,.1),(1.5,-.3),(3,-1.35),(4.4,-2.85),(5.7,-4.7),(6.5,-6.)); mid=spl((0,-.05),(1.5,-.12),(3,-.24),(4.4,.0),(5.7,.95),(6.5,1.75))
    body=lambda p:loft(p,-4.2,4.6,spl((-4.2,.7),(-1,1.4),(1.6,1.55),(4.6,1.3)),spl((-4.2,.3),(-2.4,.95),(-1.,1.36),(1.,1.62),(2.9,1.32),(4.6,.72)),
        spl((-4.2,.2),(-2,.5),(0,.86),(3,.86),(4.6,.55)),spl((-4.2,.1),(1,-.02),(4.6,-.22)),sharp=(.5,.52),n=2.15)
    w=lambda p:wing(p,.0,5.7,lead,spl((0,4.1),(1.5,3.3),(3,2.),(4.4,1.15),(5.7,.65),(6.5,.55)),spl((0,.52),(1.5,.42),(3,.24),(4.4,.14),(5.7,.09),(6.5,.08)),mid,n=2.)
    pod=lambda p:loft(p,-4.5,1.4,spl((-4.5,2.42),(-2,2.2),(1.4,1.3),(2.9,1.1)),spl((-4.5,.47),(-2,.56),(1.4,.3),(2.9,.25)),spl((-4.5,.42),(-2,.44),(1.4,.25),(2.9,.2)),
        spl((-4.5,.1),(1.4,.03),(2.9,.0)),sharp=(.3,.5),n=2.5)
    eng=[(1.18,-4.15,.115,(.88,.29))]
    def d(p):
        a=smin(.26,dist(body,p),dist(w,p)); a=smin(.14,a,dist(pod,p)); return bores(a,p,eng)
    def marks(p):
        x,y,z=p; q=np.abs(x)
        lo=spl((-.8,.56),(1.,.5),(3,.24),(4.6,.0))(y); hi=spl((-.8,1.06),(1.,1.2),(2.4,1.2),(4.5,1.3))(y)
        g=smin(.05,z-lo,hi-z,(y+.25+(z-.7)*.9)*.75)
        out=step(3.6,3.9,q)
        return dict(glass=g,belly=mid(q)-.1-.3*step(1.2,3.6,y)*(1-step(1,2,q))-z,accent=np.minimum(.075-np.abs(q-4.75-.12*(y+4)),1.),
            l0=y-(1.6+(z-.7)*-.35),l1=only(q-3.0-.1*(y+2),step(.6,1.2,y)),l2=only(y+.75,step(2.0,2.2,q)),l3=y+3.3,l4=y-3.4+0*z,l5=only(q-.42,step(.5,1.,y)))
    return dict(d=d,marks=marks,box=((0,5.95),(-5.7,4.9),(-1.1,1.8)),engines=eng,S=1.,floor=-.62,rows=[(1.5,0.),(.35,0.)],stand=(-.75,.3),wall=-2.6,half=.95,store=-1.35,lens=dict(front=60,side=74,back=58),name='manta',pillar=.05)

def swan():
    """3: a long slim hull, and an engine on each side at the end of an arched wing."""
    body=lambda p:loft(p,-5.4,6.7,spl((-5.4,.3),(-3,.75),(1.8,1.14),(4,1.),(6.7,.62)),spl((-5.4,.28),(-3,.68),(1.2,1.4),(3.4,1.06),(6.7,.42)),
        spl((-5.4,.26),(-3,.55),(3,.88),(6.7,.42)),spl((-5.4,.72),(-2,.24),(2,0),(6.7,-.42)),sharp=(.5,.56),n=2.12)
    w=lambda p:wing(p,.0,3.5,spl((0,-1.5),(1.5,-1.85),(3.,-2.3)),spl((0,1.7),(1.5,1.15),(3.,1.3)),spl((0,.24),(1.5,.13),(3.,.17)),spl((0,.8),(1.1,.95),(2.1,.6),(3.,-.38),(3.5,-.42)),end=.5)
    pod=lambda p:loft((np.abs(p[0]),p[1],p[2]),-5.6,2.2,spl((-5.6,.68),(-3,.7),(0,.56),(2.2,.26)),spl((-5.6,.68),(-3,.7),(0,.56),(2.2,.26)),spl((-5.6,.68),(-3,.7),(0,.56),(2.2,.26)),
        spl((-5.6,-.4),(2.2,-.46)),side=2.9,sharp=(.18,.54),n=2.)
    fin=lambda p:wing((np.maximum(p[2]-.35,0),p[1],p[0]),.0,1.85,spl((0,-2.5),(.9,-3.35),(1.85,-4.8),(2.3,-5.6)),spl((0,1.25),(.9,.8),(1.85,.5),(2.3,.4)),spl((0,.12),(1.95,.085)),C(0.))
    eng=[(2.9,-5.25,-.4,.5)]
    def d(p):
        a=smin(.16,dist(body,p),dist(w,p)); a=smin(.13,a,dist(pod,p)); a=smin(.12,a,smax(.03,dist(fin,p),.35-p[2])); return bores(a,p,eng)
    waist=spl((-6,.55),(-3,.12),(2,-.34),(6.7,-.52))
    def marks(p):
        x,y,z=p; q=np.abs(x); out=step(1.3,1.7,q)
        lo=spl((-.4,.36),(1.,.38),(3,.22),(5,-.02),(6.5,-.2))(y); hi=spl((-.4,.96),(1.,1.08),(2.4,1.04),(5,1.2))(y)
        g=smin(.05,z-lo,hi-z,(y-.2+(z-.7)*.5)*.9,(5.6-y)*.8)-3*out
        return dict(glass=g,belly=waist(y)*(1-out)-.62*out-z,accent=np.maximum(.045-np.abs(z-waist(y)-.12)-2*out,np.minimum(.09-np.abs(y-.55),(q-1.8)*.5)),
            l0=only(y-(1.85+(z-.7)*-.35),out),l1=only(y+.45+(z-.5)*.35,out),l2=y+3.7,l3=only(y-4.6,out),l4=only(pane(y,z,-1.,.2,.85,1.3,.25),out),l5=only(q-.36,step(.5,1.,y)))
    return dict(d=d,marks=marks,box=((0,3.75),(-5.95,7),(-1.4,2.6)),engines=eng,S=1.,floor=-.5,rows=[(1.6,0.)],stand=None,wall=0,half=.8,lens=dict(front=66,side=68,back=66),name='swan',pillar=.05)

def bores(a,p,eng):
    x,y,z=p; x=np.abs(x)
    for ex,ey,ez,r in eng:
        rx,rz=r if isinstance(r,tuple) else (r,r)
        q=(np.sqrt(((x-ex)/rx)**2+((z-ez)/rz)**2+1e-6)-1)*min(rx,rz)
        a=smax(.05,a,-smax(.04,q,y-ey-.55))
    return a
ALL=[drop,manta,swan]
