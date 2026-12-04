// Compact the two largest observed maps in a disposable Takeon build checkout.
// Mars retains every terrain sample, quantized to the nearest 8 metres. Mercury
// retains its global colour map at half resolution. Original sources are never
// edited and all other runtime assets are left intact.
package main

import (
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"os"
	"path/filepath"
)

func main() {
	if len(os.Args) != 2 {
		panic("usage: takeon-compact <takeon checkout>")
	}
	dir := filepath.Join(os.Args[1], "go", "data", "planetary")
	if err := compactMars(filepath.Join(dir, "mars_mola.png")); err != nil {
		panic(err)
	}
	if err := compactMercury(filepath.Join(dir, "mercury.jpg")); err != nil {
		panic(err)
	}
}

func read(path string) (image.Image, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	im, _, err := image.Decode(f)
	return im, err
}

func write(path string, encode func(*os.File) error) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".compact-*")
	if err != nil {
		return err
	}
	name := f.Name()
	defer os.Remove(name)
	if err := encode(f); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(name, path)
}

func compactMars(path string) error {
	im, err := read(path)
	if err != nil {
		return err
	}
	if _, ok := im.(*image.Gray16); !ok {
		return fmt.Errorf("%s is not 16-bit grayscale", path)
	}
	b := im.Bounds()
	out := image.NewGray16(b)
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			v := uint32(color.Gray16Model.Convert(im.At(x, y)).(color.Gray16).Y)
			v = (v + 4) / 8 * 8
			if v > 65535 {
				v = 65535
			}
			out.SetGray16(x, y, color.Gray16{Y: uint16(v)})
		}
	}
	return write(path, func(f *os.File) error { return png.Encode(f, out) })
}

func compactMercury(path string) error {
	im, err := read(path)
	if err != nil {
		return err
	}
	b := im.Bounds()
	if b.Dx()%2 != 0 || b.Dy()%2 != 0 {
		return fmt.Errorf("%s must have even dimensions", path)
	}
	out := image.NewRGBA(image.Rect(0, 0, b.Dx()/2, b.Dy()/2))
	for y := 0; y < out.Bounds().Dy(); y++ {
		for x := 0; x < out.Bounds().Dx(); x++ {
			var r, g, bl uint32
			for dy := 0; dy < 2; dy++ {
				for dx := 0; dx < 2; dx++ {
					cr, cg, cb, _ := im.At(b.Min.X+x*2+dx, b.Min.Y+y*2+dy).RGBA()
					r += cr
					g += cg
					bl += cb
				}
			}
			out.SetRGBA(x, y, color.RGBA{R: uint8(r / 4 >> 8), G: uint8(g / 4 >> 8), B: uint8(bl / 4 >> 8), A: 255})
		}
	}
	return write(path, func(f *os.File) error { return jpeg.Encode(f, out, &jpeg.Options{Quality: 90}) })
}
