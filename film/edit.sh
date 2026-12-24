# usage: edit.sh shot...   one encoded file per shot, 1920x1080, 24 fps
set -e
B='scale=1920:1080:flags=lanczos,unsharp=5:5:0.55'
E="-c:v libx264 -preset veryfast -crf 19 -pix_fmt yuv420p -r 24"
cap(){ echo "[$1:v]format=rgba,fade=in:st=$2:d=0.45:alpha=1,fade=out:st=$3:d=0.35:alpha=1[c$1]"; }
one(){ # shot dir dur extra cap in out [cap in out]
 s=$1 d=$2 n=$3 x=$4; shift 4; in=""; fc="[0:v]$B$x[v0]"; k=1; last=v0
 while [ $# -gt 0 ]; do in="$in -loop 1 -framerate 24 -t $n -i cap/$1.png"; fc="$fc;$(cap $k $2 $3);[$last][c$k]overlay=format=auto[v$k]"; last=v$k; k=$((k+1)); shift 3; done
 ffmpeg -v error -y -framerate 24 -i $d/%04d.png $in -filter_complex "$fc;[$last]noise=alls=3:allf=t,format=yuv420p[o]" -map "[o]" -t $n $E cut/L$s.tmp.mp4 && mv cut/L$s.tmp.mp4 cut/L$s.mp4; }
for s in $@; do case $s in
 a) one a out/final_a 5 ",fade=in:st=0:d=0.8" a 1.3 4.55;;
 b) one b out/final_b 6 "" b1 0.35 2.6 b2 3.0 5.6;;
 c) one c out/final_c 4.5 "" c1 0.4 1.9 c2 2.2 3.75;;
 d) one d out/final_d 5 "" d 0.7 4.3;;
 e) one e out/final_e 4.5 "" e 0.8 4.1;;
 f) one f out/final1 4 "" f 1.4 3.6;;
 g) ffmpeg -v error -y -framerate 24 -i endf/%04d.jpg -vf "fade=in:st=0:d=0.3,fade=out:st=3.6:d=0.4,noise=alls=2:allf=t,format=yuv420p" -t 4 $E cut/Lg.mp4;;
esac; done
