#!/bin/sh
# tools/sheet.sh out.jpg cols width img...  : contact sheet
o=$1; c=$2; w=$3; shift 3; d=$(dirname "$0"); n=$#; i=0; in=""; f=""; for x in "$@"; do in="$in -i $x"; f="$f[$i]scale=$w:-2,setsar=1[v$i];"; i=$((i+1)); done
i=0; l=""; s=""; h=$((w*9/16)); while [ $i -lt $n ]; do l="$l[v$i]"; s="$s$((i%c*w))_$((i/c*h))|"; i=$((i+1)); done
if [ $n -eq 1 ]; then "$d/../node_modules/ffmpeg-static/ffmpeg" -y -loglevel error -i "$1" -vf scale=$w:-2 "$o"; else
"$d/../node_modules/ffmpeg-static/ffmpeg" -y -loglevel error $in -filter_complex "$f${l}xstack=inputs=$n:layout=${s%|}:fill=black" -frames:v 1 "$o"; fi
