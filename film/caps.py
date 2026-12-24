from PIL import Image, ImageDraw, ImageFont, ImageFilter
F='/usr/share/fonts/truetype/google-fonts/ofl/dmsans/DMSans[opsz,wght].ttf'
def font(s,w):
    f=ImageFont.truetype(F,s); f.set_variation_by_axes([40 if s>40 else 14,w]); return f
def shade(name):
    import math
    im=Image.open(f'cap/{name}.png'); g=Image.new('L',(1,1080)); [g.putpixel((0,y),int(205*max(0,(y-640)/440)**1.1)) for y in range(1080)]
    b=Image.new('RGBA',im.size,(2,14,9,0)); b.putalpha(g.resize(im.size)); Image.alpha_composite(b,im).save(f'cap/{name}.png')
def cap(name,lines,x,y,size=92,align='l',col='#f3f8f5',w=600,small=None):
    im=Image.new('RGBA',(1920,1080),(243,248,245,0)); d=ImageDraw.Draw(im); f=font(size,w)
    for i,t in enumerate(lines): d.text((x,y+i*size*1.1),t,font=f,fill=col,anchor={'l':'ls','m':'ms'}[align])
    if small: d.text((small[1],small[2]),small[0],font=font(28,500),fill=(200,212,205,215),anchor=small[3])
    a=im.getchannel('A').filter(ImageFilter.GaussianBlur(22)).point(lambda v:min(255,int(v*1.5))); sh=Image.new('RGBA',im.size,(0,0,0,0)); sh.putalpha(a); im=Image.alpha_composite(sh,im)
    im.save(f'cap/{name}.png')
cap('a',['Developers are owed $1.7 million.'],960,960,88,'m')
cap('b1',['It\u2019s sitting at the bottom.'],960,960,88,'m')
cap('b2',['Over 10,000 developers','haven\u2019t collected it.'],960,870,88,'m')
cap('c1',['They don\u2019t','notice.'],150,520,104)
cap('c2',['Or they don\u2019t','trust it.'],150,520,104)
cap('d',['So we\u2019re bringing it up.'],960,960,88,'m')
cap('e',['Paid as a GitHub','sponsorship.','Straight to','their bank.'],1175,390,84,small=('Example payment',1178,745,'ls'))
cap('f',['No wallet. No claiming.'],960,210,88,'m')
shade('d'); shade('b1'); shade('b2')
