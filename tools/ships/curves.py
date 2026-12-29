import json,os,numpy as np
from form import spl
def rows(which):
    y0,L=(-5.6,11.2) if which==0 else (-5.8,10.8); y=y0+np.linspace(0,1,256)*L
    if which==0: a=spl((-1.2,.5),(-.6,.46),(1.,.4),(3,.2),(4.2,.0),(5.,-.1))(y); b=spl((-1.2,.9),(-.6,1.),(1.,1.12),(2.4,1.16),(4.5,1.3))(y); c=spl((-6,-.2),(-2,-.44),(2,-.42),(5.1,-.3))(y); q=0*y
    else: a=spl((-.8,.56),(1.,.5),(3,.24),(4.6,.0))(y); b=spl((-.8,1.06),(1.,1.2),(2.4,1.2),(4.5,1.3))(y); c=0*y; q=spl((0,-.05),(1.5,-.12),(3,-.24),(4.4,.0),(5.7,.95),(6.5,1.75))(np.linspace(0,7,256))
    f=lambda *v:[round(float(x),5) for x in np.stack(np.broadcast_arrays(*v),1).ravel()]
    return dict(**{'from':y0,'long':L},rows=[f(a,b,c,0*y+1),f(q,0*y,0*y,0*y+1)])
json.dump(dict(drop=rows(0),ray=rows(1)),open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../src/render/story/ships/curves.json'),'w'),separators=(',',':'))
