cd ~/tgu
r() { LEGS="$2" timeout 1500 npx vitest run -c probes/m04/vitest.config.ts probes/m04/transfer.test.ts --disable-console-intercept > ~/m04/t$1.log 2>&1; }
r 1 'earth>moon,earth>moon:6000,earth>moon::9,moon>earth:9000,moon>earth:5000,moon>earth:12000:12,earth>venus,mars>earth' &
r 2 'earth>mars,earth>mars::200,jupiter>io,jupiter>europa,io>europa,ganymede>callisto,callisto>jupiter,saturn>titan' &
r 3 'titan>saturn,titan>rhea,earth>mercury,neptune>triton,triton>neptune,pluto>charon,mars>phobos,jupiter>callisto,uranus>titania' &
wait
