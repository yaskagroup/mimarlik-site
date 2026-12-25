
import struct,unicodedata
def load(src):
    import import_max as m
    f=m.ImportMaxFile(src)
    for n in [d.name for d in f.direntries if d]:
        if n.startswith("FileAsset"):
            with f.openstream(n) as h: d=h.read()
    out={};p=0
    def st(p):
        n=struct.unpack_from('<I',d,p)[0]; s=d[p+4:p+4+2*n].decode('utf-16le'); return s,p+4+2*n+2
    while p+20<len(d):
        g=d[p:p+16]; p+=16
        t,p=st(p); a,p=st(p); b,p=st(p)
        out[bytes(g)]=(t,unicodedata.normalize('NFC',a),unicodedata.normalize('NFC',b))
    return out
