#!/usr/bin/env python3
"""Generate public/catalog.json from the original LIBS folder (web fallback)."""
import os, re, json, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
LIBS = os.path.join(ROOT, 'src-tauri', 'resources', 'LIBS')

def latin1(b): return b.decode('latin-1')

def parse(data):
    parts=[]; i=0
    while True:
        i=data.find(b'(8(', i)
        if i<0: break
        pos=i+3; name=None
        if pos<len(data) and data[pos:pos+1]==b'l':
            j=data.find(b'(j', pos, pos+80)
            if j>=0:
                m=re.match(rb'\(j([0-9A-Fa-f]+) "', data[j:])
                if m:
                    n=int(m.group(1),16); s=j+m.end(); name=latin1(data[s:s+n])
        else:
            while pos<len(data) and not re.match(rb'[0-9A-Fa-f]', data[pos:pos+1]): pos+=1
            m=re.match(rb'([0-9A-Fa-f]+)\s*"', data[pos:])
            if m:
                n=int(m.group(1),16); s=pos+m.end(); name=latin1(data[s:s+n])
        nxt=data.find(b'(8(', i+3)
        end=nxt if nxt>=0 else len(data)
        block=data[i:end]
        if name:
            name=name.rstrip('\x00 )').strip()
            if name:
                pins=[]
                for pm in re.finditer(rb'\(h([0-9A-Fa-f]+) "', block):
                    n=int(pm.group(1),16); s=pm.end(); p=latin1(block[s:s+n]).rstrip('\x00 )').strip()
                    if p and p not in pins and len(p)<40: pins.append(p)
                parts.append({'name':name,'pins':pins})
        i=end
    return parts

def main():
    libs=[]
    for f in sorted(os.listdir(LIBS)):
        if not f.lower().endswith('.clf'): continue
        p=os.path.join(LIBS,f)
        parts=parse(open(p,'rb').read())
        parts.sort(key=lambda x:x['name'].lower())
        libs.append({'name':f,'path':f,'parts':parts})
    out={'dir':'LIBS','libraries':libs,'warnings':[]}
    os.makedirs(os.path.join(ROOT,'public'),exist_ok=True)
    json.dump(out,open(os.path.join(ROOT,'public','catalog.json'),'w'),ensure_ascii=False,indent=1)
    print('libraries',len(libs),'parts',sum(len(l['parts']) for l in libs))

if __name__=='__main__': main()
