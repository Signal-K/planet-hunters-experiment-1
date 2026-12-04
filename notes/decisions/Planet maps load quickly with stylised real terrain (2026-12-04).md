# Planet maps load quickly with stylised real terrain

Liam, 4 December 2026: planet and moon builds/textures should appear immediately on the solar-system map. Their appearance should be slightly low-poly and based on real terrain and mappings where available, rather than photorealistic. Preserve the successful distinctive gas-giant appearance.

The first implementation precomputes Takeon's fixed map samples and blends observed colour with procedural biomes for supported rocky worlds. Other bodies remain procedural; the samples are not claims of scientific observation. Landing and scanning still use the full Takeon runtime. Reducing the finished runtime itself remains open: its embedded planetary imagery and Mars elevation dominate its size and removing them would affect existing terrain scenes.
