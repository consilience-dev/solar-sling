#!/bin/sh
# Several stills at once, side by side: sheet.sh width height name:query ...
cd "$(dirname "$0")/../.." || exit 1
w=$1; h=$2; shift 2
for s in "$@"; do node trials/webgpu/stills.mjs "$s&w=$w&h=$h" | head -4 | cut -c1-260 & done; wait
python3 - "$w" "$h" "$@" <<'P'
import sys
from PIL import Image
w,h=int(sys.argv[1]),int(sys.argv[2]);n=[a.split(':')[0] for a in sys.argv[3:]]
c=2 if len(n)>1 else 1;s=Image.new('RGB',(w*c,h*((len(n)+c-1)//c)))
for i,k in enumerate(n):s.paste(Image.open(f'out/webgpu/{k}.png').convert('RGB'),(i%c*w,i//c*h))
s.save('out/webgpu/sheet.png')
P
