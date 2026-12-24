# Original score and effects, synthesised. 48 kHz stereo.
import numpy as np, wave
SR=48000; D=33.0; N=int(SR*D); rng=np.random.default_rng(4); L=np.zeros(N); R=np.zeros(N); wetL=np.zeros(N); wetR=np.zeros(N)
def add(x,t,g=1,pan=0,wet=.3):
    i=int(t*SR); x=x[:max(0,N-i)]; a=g*np.cos((pan+1)*np.pi/4)*1.2; b=g*np.sin((pan+1)*np.pi/4)*1.2
    L[i:i+len(x)]+=x*a; R[i:i+len(x)]+=x*b; wetL[i:i+len(x)]+=x*a*wet; wetR[i:i+len(x)]+=x*b*wet
def T(d): return np.arange(int(d*SR))/SR
def band(x,lo,hi):
    f=np.fft.rfft(x); q=np.fft.rfftfreq(len(x),1/SR); f*=1/(1+(q/hi)**6)*(1-1/(1+(q/max(lo,1))**4)); return np.fft.irfft(f,len(x))
def noise(d,lo,hi): x=band(rng.standard_normal(int(d*SR)),lo,hi); return x/np.abs(x).max()
def env(n,a,r): e=np.ones(n); a=int(a*SR); r=int(r*SR); e[:a]=np.sin(np.linspace(0,np.pi/2,a))**2; e[-r:]*=np.cos(np.linspace(0,np.pi/2,r))**2; return e
def pad(fs,d,a,r,bright=5):
    t=T(d); x=np.zeros(len(t))
    for f in fs:
        for det in (-.0025,0,.0028):
            for k in range(1,bright+1): x+=np.sin(2*np.pi*f*k*(1+det)*t+rng.uniform(0,6.3))/k**1.7
    return x/len(fs)/3*env(len(t),a,r)
def bell(f,d=2.2,m=(1,2.76,5.4,8.93),br=1):
    t=T(d); return sum(np.sin(2*np.pi*f*k*t+i)*np.exp(-t*(1.6+i*2.4)/ (d/2.2))*br**i/(i+1) for i,k in enumerate(m))*np.minimum(1,t*400)
def coin(f=2300,d=.9): t=T(d); return sum(np.sin(2*np.pi*f*k*t)*np.exp(-t*q)*a for k,q,a in ((1,7,1),(1.51,9,.7),(2.34,13,.5),(3.12,18,.35)))+np.exp(-t*220)*rng.standard_normal(len(t))*.5
def thud(f=52,d=1.6): t=T(d); return np.sin(2*np.pi*(f*t+f*.35*(1-np.exp(-t*14))/14*3))*np.exp(-t*3.2)*np.minimum(1,t*200)
A=dict(A1=55,C2=65.4,D2=73.4,E2=82.4,F2=87.3,G2=98,A2=110,C3=130.8,D3=146.8,E3=164.8,F3=174.6,G3=196,A3=220,B3=246.9,C4=261.6,D4=293.7,E4=329.6,G4=392,B4=493.9,C5=523.3,D5=587.3,E5=659.3,G5=784)
c=lambda *k:[A[x] for x in k]
# the deep
rum=noise(15.4,22,140); t=T(15.4); add(rum*(.75+.25*np.sin(t*.7))*env(len(t),1.5,.25),0,.30,0,.2)
wat=noise(15.4,250,900); add(wat*(.5+.5*np.sin(t*.43+1))*env(len(t),2,.3),0,.035,-.4,.5); add(noise(15.4,250,900)*env(len(t),2,.3),0,.03,.4,.5)
add(pad(c('A1','E2','C3'),6.2,1.6,1.4,4),0,.42); add(pad(c('F2','C3','A2'),6.2,1.2,1.3,4),4.8,.40); add(pad(c('D2','A2','F3'),4.6,.8,.12,5),10.7,.36,0,.25)
for k,(tt,n) in enumerate([(.5,'E4'),(1.75,'C4'),(3.0,'A3'),(4.2,'G3'),(5.6,'A3'),(7.4,'E3'),(9.2,'C4')]): add(bell(A[n]*2,3,br=.45),tt,.15,(-.5,.5)[k%2],.9)
for i in range(26):  # coins touching the bottom, heard through water
    x=band(np.pad(coin(rng.uniform(900,1500),.6),(0,2000)),200,1500); add(x,rng.uniform(5.1,10.6),rng.uniform(.04,.10),rng.uniform(-.8,.8),1)
add(thud(44),5.0,.5,0,.4)
for i in range(30): tt=rng.uniform(.2,9.5); d=.09; q=T(d); f0=rng.uniform(350,800); add(np.sin(2*np.pi*(f0*q+f0*3*q*q))*np.sin(np.pi*q/d),tt,.022,rng.uniform(-.7,.7),.8)
# the phone nobody answers
for i,f in enumerate((8,22,36,48)):
    q=T(.34); bz=np.sign(np.sin(2*np.pi*158*q))*.35*((q<.13)|(q>.19)); add(band(bz*env(len(q),.004,.03),60,900),11+f/24,.30,.25,.1); add(bell(740,.5,(1,2),.5)+.7*np.roll(bell(988,.5,(1,2),.5),int(.07*SR)),11+f/24,.085,.25,.2)
for i in range(4): q=noise(.28,500,3500); add(q*np.sin(np.linspace(0,np.pi,len(q)))**2,11+(72+i*3)/24,.07,.2-.3*i/3,.3)
add(coin(420,.12),11+92/24,.10,.25,.1)
# rising
rt=T(5.0); s=noise(5.0,300,5200)*(rt/5)**2.6; add(s,15.5,.12,-.3,.4); add(noise(5.0,300,5200)*(rt/5)**2.6,15.5,.12,.3,.4)
add(thud(48,2),15.5,.6,0,.4); add(np.sin(2*np.pi*(55*rt+5.5*rt*rt))*(rt/5)**1.5*env(len(rt),.3,.05),15.5,.16,0,.2)
add(pad(c('F2','C3','A3','E4'),2.9,.5,.6,6),15.5,.46); add(pad(c('G2','D3','B3','D4'),2.7,.4,.12,8),17.9,.52)
for i in range(20): tt=15.9+4.4*(i/20)**.75; add(bell(A[('C4','E4','G4','B4','C5','D5','E5','G5')[i*7//19]]*1,1.3,br=.5),tt,.05+.05*i/20,(-.6,.6)[i%2],.7)
for i in range(34): add(coin(rng.uniform(1700,3000),.5),16.2+4.2*rng.random()**.7,rng.uniform(.012,.04),rng.uniform(-.9,.9),.6)
# it lands
add(thud(55,2.4),20.5,.95,0,.35); add(noise(2.2,1500,9000)*np.exp(-T(2.2)*2.6),20.5,.07,0,.7)
add(pad(c('C2','G2','C3','E3','G3'),5.0,.02,1.2,7),20.5,.55); add(pad(c('F2','A2','C3','A3','C4'),4.6,.5,1.2,7),24.8,.5); add(pad(c('C2','G2','C3','E3','G3','D4'),4.4,.3,2.6,7),28.7,.55)
for j,n in enumerate(('G4','C5','E5')): add(bell(A[n],2.4,br=.7),20.78+j*.09,.2,(-.2,0,.2)[j],.6)
for i in range(13): add(coin(2900,.05),20.5+(18+i*2.1)/24,.018,.1,.1)
for j,n in enumerate(('E5','G5')): add(bell(A[n]*2,1.6,br=.5),20.5+54/24+j*.1,.10,.3,.6)
add(coin(2100,1.1),25+22/24,.22,-.4,.4)
for i in range(12): add(coin(1900+i*40,.35),25+26/24+1.85*(1-.80**i)/(1-.80**12),.05+.012*i*.5,-.4,.35)
add(coin(1700,1.2),25+72/24,.16,-.4,.5)
for j,n in enumerate(('C5','E5','G5')): add(bell(A[n],3.2,br=.6),29.05+j*.16,.17,(-.3,.3,0)[j],.8)
add(thud(50,2),29.0,.55,0,.3)
def reverb(x,seed):
    r=np.random.default_rng(seed); n=int(2.8*SR); q=np.arange(n)/SR; ir=band(r.standard_normal(n),120,4200)*np.exp(-q*2.3); ir/=np.sqrt((ir**2).sum()); m=1<<int(np.ceil(np.log2(N+n))); return np.fft.irfft(np.fft.rfft(x,m)*np.fft.rfft(ir,m),m)[:N]
L+=.55*reverb(wetL,1); R+=.55*reverb(wetR,2)
g=np.ones(N); i=int((11+92/24)*SR); j=int(15.5*SR); g[i:j]=np.linspace(1,.12,j-i)**.5   # the phone goes dark
f=int(1.3*SR); g[-f:]*=np.cos(np.linspace(0,np.pi/2,f))
x=np.stack([L*g,R*g]); x=np.tanh(x/np.abs(x).max()*1.7); x*=.89/np.abs(x).max()
w=wave.open('sound.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x.T*32767).astype('<i2').tobytes()); w.close()
b=[round(float(20*np.log10(np.sqrt((x[:,int(k*SR):int((k+1)*SR)]**2).mean())+1e-9)),1) for k in range(33)]; print(b)
