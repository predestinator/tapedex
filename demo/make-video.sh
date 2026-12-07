#!/usr/bin/env bash
# Muxes each recorded scene with its narration and joins them into demo/tapedex-demo.mp4.
set -euo pipefail
cd "$(dirname "$0")/work"
: > list.txt
for s in s0 s1 s2 s3 s4 s5 s6 s7 s8 s9; do
  v=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $s.webm)
  a=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $s.mp3)
  t=$(python3 -c "print(round(max($v, $a + 1.0), 2))")
  # hold the last frame if the narration runs longer than the recording
  ffmpeg -v error -y -i $s.webm -i $s.mp3 \
    -filter_complex "[0:v]fps=25,scale=1280:800,tpad=stop_mode=clone:stop_duration=6,format=yuv420p[v];[1:a]adelay=400|400,apad[a]" \
    -map "[v]" -map "[a]" -t $t -c:v libx264 -preset veryfast -crf 21 -c:a aac -b:a 128k -ar 44100 -ac 2 $s.mp4
  echo "file $s.mp4" >> list.txt
done
ffmpeg -v error -y -f concat -safe 0 -i list.txt -c:v libx264 -preset veryfast -crf 21 -c:a aac -b:a 128k -movflags +faststart ../tapedex-demo.mp4
ffprobe -v error -show_entries format=duration -of csv=p=0 ../tapedex-demo.mp4
