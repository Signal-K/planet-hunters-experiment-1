package main

import (
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

func TestMarsRetainsResolutionAndBoundsElevationError(t *testing.T) {
	path := filepath.Join(t.TempDir(), "mars.png")
	original := image.NewGray16(image.Rect(0, 0, 4, 2))
	values := []uint16{0, 1, 7, 8, 12345, 32768, 65531, 65535}
	for i, v := range values {
		original.SetGray16(i%4, i/4, color.Gray16{Y: v})
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	if err = png.Encode(f, original); err != nil {
		t.Fatal(err)
	}
	f.Close()
	if err := compactMars(path); err != nil {
		t.Fatal(err)
	}
	decoded, err := read(path)
	if err != nil {
		t.Fatal(err)
	}
	if decoded.Bounds() != original.Bounds() {
		t.Fatal("changed Mars map dimensions")
	}
	for i, v := range values {
		got := int(color.Gray16Model.Convert(decoded.At(i%4, i/4)).(color.Gray16).Y)
		delta := got - int(v)
		if delta < -4 || delta > 4 {
			t.Fatalf("sample %d changed by %d metres", i, delta)
		}
	}
}

func TestMercuryRetainsGlobalExtentAtHalfResolution(t *testing.T) {
	path := filepath.Join(t.TempDir(), "mercury.jpg")
	im := image.NewRGBA(image.Rect(0, 0, 8, 4))
	for y := 0; y < 4; y++ {
		for x := 0; x < 8; x++ {
			im.SetRGBA(x, y, color.RGBA{R: uint8(x * 30), G: uint8(y * 60), A: 255})
		}
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	if err = jpeg.Encode(f, im, &jpeg.Options{Quality: 95}); err != nil {
		t.Fatal(err)
	}
	f.Close()
	if err := compactMercury(path); err != nil {
		t.Fatal(err)
	}
	decoded, err := read(path)
	if err != nil {
		t.Fatal(err)
	}
	if decoded.Bounds() != image.Rect(0, 0, 4, 2) {
		t.Fatalf("wrong Mercury dimensions: %v", decoded.Bounds())
	}
	left, _, _, _ := decoded.At(0, 0).RGBA()
	right, _, _, _ := decoded.At(3, 0).RGBA()
	if left >= right {
		t.Fatal("Mercury longitude ordering lost")
	}
}
