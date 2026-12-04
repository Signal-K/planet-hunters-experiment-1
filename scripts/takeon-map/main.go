// Build the fixed prime-meridian map samples using a Takeon checkout:
// cd /path/to/takeon/go && go run /path/to/landnam/scripts/takeon-map/main.go /path/to/landnam/web/public/map-orbits
package main

import (
	"encoding/binary"
	"fmt"
	"math"
	"os"
	"path/filepath"

	takeon "github.com/Signal-K/takeon-go"
)

func main() {
	if len(os.Args) != 2 {
		panic("expected output directory")
	}
	if err := os.MkdirAll(os.Args[1], 0755); err != nil {
		panic(err)
	}
	for _, profile := range takeon.SolarProfiles() {
		var seed uint32 = 2166136261
		for _, c := range profile.ID {
			seed = (seed ^ uint32(c)) * 16777619
		}
		orbit, err := takeon.PrepareVersionedSolarOrbit(1, profile.ID, seed, 0, 0, 1.5, 119, 119)
		if err != nil {
			panic(err)
		}
		names, lookup := []string{}, map[string]byte{}
		for _, sample := range orbit.Patch {
			if _, ok := lookup[sample.Biome]; !ok {
				lookup[sample.Biome] = byte(len(names))
				names = append(names, sample.Biome)
			}
		}
		var observed *takeon.ObservedPatch
		switch profile.ID {
		case "earth", "mercury", "venus", "mars", "moon":
			patch, err := takeon.SampleObservedPatch(profile.ID, 0, 0, 1.5, 119, 119)
			if err != nil {
				panic(err)
			}
			observed = &patch
		}
		f, err := os.Create(filepath.Join(os.Args[1], profile.ID+".bin"))
		if err != nil {
			panic(err)
		}
		f.Write([]byte("LNM1"))
		f.Write([]byte{byte(len(names))})
		for _, name := range names {
			f.Write([]byte{byte(len(name))})
			f.Write([]byte(name))
		}
		flag := byte(0)
		if observed != nil {
			flag = 1
		}
		f.Write([]byte{flag})
		for i, sample := range orbit.Patch {
			binary.Write(f, binary.LittleEndian, float32(sample.Radius))
			f.Write([]byte{lookup[sample.Biome]})
			if observed != nil {
				s := observed.Samples[i]
				f.Write([]byte{byte(math.Round(s.Red * 255)), byte(math.Round(s.Green * 255)), byte(math.Round(s.Blue * 255))})
			}
		}
		if err := f.Close(); err != nil {
			panic(err)
		}
		fmt.Println(profile.ID)
	}
}
