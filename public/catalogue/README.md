# HYG 4.4 local catalogue and bright sky

David Nash (Astronomy Nexus) and [contributors](https://codeberg.org/astronexus/hyg/src/commit/53e3df311869e813ace5f1ad2ec4ce909f13256c/ACKNOWLEDGMENTS.md).
The Great Unknown adaptation, 2026-12-13. [Credit, changes and license](LICENSE.txt).
Both source and adapted data are [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Reproduce

The maintainer's [Codeberg release and field definitions](https://codeberg.org/astronexus/hyg/src/commit/53e3df311869e813ace5f1ad2ec4ce909f13256c/data/hyg/README.md)
supersede the older website download and archived GitHub mirror.
The [4.4 archive](https://codeberg.org/astronexus/hyg/media/commit/53e3df311869e813ace5f1ad2ec4ce909f13256c/data/hyg/CURRENT/hyg_v44.csv.gz)
has SHA-256 `00b349893b9a53106dd488d8371e8d2fa586043e500bb3cdb8bff3931682197d`
(Git LFS object). Output SHA-256 is `584af917ceb8254416339b56aa56efc2cec0171f434dc4c4e42bd6601823b06d`.

In Boat from the repository root run `python3 tools/catalogue.py --check`
to download, verify and compare. Omit `--check` to write the file. Supply
`--source /path/to/hyg_v44.csv.gz` for offline regeneration. Reproduce the
gzip stream with Boat Linux x86-64, Python 3.12.3 and zlib 1.3. The application
and ordinary builds need no upstream connection. Public astronomy data
downloads fall outside Socket Firewall package coverage. The same command
builds and checks both files.

## Bright sky seen from Sol

The Great Unknown, 2026-12-19. `bright-4.4.bin` contains 8,114 additional
HYG points outside the 100 light-year volume, with apparent V ≤ 6.5.
Exclude the distance placeholder at 100,000 pc and above. This is a
separate optical layer in Sol's sky. It adds no travel destinations,
survey entries, masses or planetary systems. It yields buffer space
to every local star and is omitted in other systems.

Sort by apparent V, then HYG ID, brightest first. Each 20-byte row stores
five little-endian float32 values. The first three are the J2000 ecliptic
coordinates described below, in metres. The fourth is absolute V from
the apparent magnitude and distance modulus. The fifth is estimated
colour temperature in kelvin from HYG `ci` (B−V), clamped to −0.4 through
2.0, using [Ballesteros (2012), equation 14](https://arxiv.org/abs/1201.1809).
Use neutral 6600 K where the index is absent. These display estimates
include the effects of interstellar reddening in the observations.

The file is 162,280 bytes. SHA-256
`be43cf502a432c2be048fd7581d152e26b59419b9f87755ca4c61abbd18c4924`.
The same [CC BY-SA 4.0 notice](LICENSE.txt) covers both products.

## Conversion and schema

Keep all 4,049 of 119,614 records with HYG dist ≤ 100 ly, including Sol.
Distances ≥ 100,000 pc are HYG placeholders and outside the cut.
Use [IAU parsecs](https://www.iau.org/static/resolutions/IAU2015_English.pdf)
of (648000/π) × 149597870700 m and 9460730472580800 m per light-year.
The inclusive limit is about 30.66013938 pc. This is a selection from
three historical catalogues with uneven coverage, incomplete for faint stars.

Use HYG ra (hours × 15°), dec (degrees), epoch and equinox 2000.0 and
dist (pc). This keeps the angular coordinates and selection distance
consistent. HYG Cartesian lengths can differ from dist by ~0.0133 pc here.
For HYG 119616, dec agrees with the Cartesian direction while decrad differs
by ~0.156°. Approximate J2000 equatorial axes as ICRS, neglecting frame
bias. Multiply (cos δ cos α, cos δ sin α, sin δ) by distance, then rotate
about +X by [−84381.448 arcsec](https://ssd.jpl.nasa.gov/horizons/manual.html)
to place +Z at ecliptic north and +X at the equinox. No motion after J2000.
Round each axis to nearest 10⁻⁷ ly (ties to even). This adds at most
0.0032 au per axis and changes no signed 10 ly cell (floor each axis).
Grid precision does not measure astrometric accuracy.

`hyg-4.4.bin` is gzip-compressed UTF-8 JSON. Serve the file as binary.
Its internal compression must survive HTTP decoding. Rows in ascending
HYG ID order have this layout.

    [id, hip, hd, hr, gl, bf, proper, comp, comp_primary, base,
     x, y, z, spect, absmag]

Axes are signed integer ticks as above. Unavailable HIP, HD or HR IDs
are null. Blank text stays empty, including 324 missing spectra. Retain
unusual classifications, uncertainty marks and absolute visual magnitudes.
HYG supplies no per-row parallax errors here. Variability, unresolved light
and distance errors affect magnitudes and membership near the boundary.

## Identity and estimates

Use only the HYG key for identity. Version 4.4 removed five duplicate GJ
entries and left gaps. Reject repeated IDs. Retain all components, including
39 coincident pairs. Never merge by name, shared identifiers or position.
Component numbers, primary IDs and base labels are source metadata only.
21 primary references point outside the volume. HYG 38820 still refers to
deleted 118511. Some B components refer to themselves. No binary dynamics
or physical association is inferred.

HYG 0 (Sol) maps to the existing Sun at the origin with ID `sun`, using
the game's 4.83 absolute magnitude and retaining HYG 4.85 in metadata.
Other IDs are `hyg/<id>`. Display proper name, else Gliese ID, else HIP.
Search uses NFC, trimmed and collapsed whitespace and lowercase. Shared
aliases return all matches in HYG order.

### Rough mass and temperature estimates

HYG supplies neither quantity. Label **both** estimates for every non-Solar
row. The internal `estimateBasis` is null for Sol, `spectrum` when spectral
information selects the model (including the literature exceptions below)
and `magnitude` for an absolute visual magnitude alone. Blank spectra still
display as Unknown. The source strings, photometry and data file are unchanged.
All calculations use local bins in kelvin and Solar masses. The decoder
multiplies by the game's Solar mass in kg.

These are illustrative single-star proxies. Confidence is highest for
ordinary dwarfs with consistent observations. Mass is especially uncertain
for evolved stars and remnants. A single magnitude cannot distinguish a
cool dwarf from a white dwarf, resolve combined light, or fix a bad distance.
Do not use these bins for precision dynamics or infer a measured stellar
classification from them. The cutoffs below are game heuristics for this
sample. They have no statistical confidence level.

- **Dwarfs.** We rounded representative points along
  [Mamajek's 2022.04.16 sequence](https://www.pas.rochester.edu/~emamajek/EEM_dwarf_UBVIJHK_colors_Teff.txt)
  (see [Pecaut & Mamajek 2013](https://doi.org/10.1088/0067-0049/208/1/9)).
  Use the nearest subtype within the leading group if its expected absolute
  V magnitude agrees within one magnitude. Otherwise use the nearest V bin
  alone, also for missing or unnumbered types, rejected giants and composite
  dwarf spectra marked comp, + or SB. Ties favour the earlier bin.
  GJ 3106 (B5, 9.494) and GJ 3220B (a, 16.266) therefore get low-confidence
  faint proxies. Neither has support here for a massive hot dwarf.
- **Subdwarfs.** Allow sd and VI up to two magnitudes fainter than the
  sequence. Use a magnitude-based mass and allow 200 K extra for compatible
  M subdwarfs following the trend in [Lodieu et al.](https://arxiv.org/abs/1907.03674).
  The old sd labels alone provide no reliable metallicity.
- **Evolved stars.** Accept III through absolute V 3.2 and IV through 4,
  including transition and combined types. Use broad temperature groups
  informed by [van Belle et al.](https://arxiv.org/abs/2107.09205) and
  representative masses. For example, the early K giant bin is 4800 K,
  1.8 Solar masses. Compare [Pollux](https://www.aanda.org/articles/aa/pdf/2012/07/aa19332-12.pdf),
  [Arcturus](https://arxiv.org/abs/1109.4425),
  [Aldebaran](https://arxiv.org/abs/1802.09812) and
  [Gacrux](https://arxiv.org/abs/1811.11865). The mass of an individual
  giant cannot be determined from its subtype.
- **White dwarfs.** Uppercase D types here all have absolute V ≥ 10.
  Lowercase d marks an ordinary dwarf. Use 0.6 Solar masses as a population
  proxy ([McCleery et al.](https://arxiv.org/abs/2006.00874)) and coarse
  cooling bins based on the [Montréal models](https://www.astro.umontreal.ca/~bergeron/CoolingModels/)
  (Table_Mass_0.60, hydrogen, V). Use the
  [Sion et al.](https://adsabs.harvard.edu/pdf/1983ApJ...269..253S)
  temperature index when available, rounding 50400 K divided by the index
  to thousands of kelvin and rejecting deviations over 30% from the cooling
  bin. Old types, other compositions and unusual masses limit this check.
- **Individual exceptions.** Capella's combined M1: comp entry is much
  too bright for an M dwarf. Following [Torres et al.](https://arxiv.org/abs/1505.07461),
  use separate rounded giant estimates for HYG 24549 and 118360 (Gl 194A/B),
  5000 and 5700 K at about 2.5 Solar masses each. This is a component
  assignment assumption. Retain the original combined magnitude on A.
  For Sirius B (118441) use 25000 K and one Solar mass following
  [Bond et al.](https://arxiv.org/abs/1703.10625). No live lookups.

## Independent checks

Tests compare individual temperature and mass ranges including the
[Alpha Centauri system](https://arxiv.org/abs/1611.03495), Sirius and
the giants above. Whole-sample magnitude envelopes check for gross
inconsistencies separately from the white dwarf sequence. Passing them
does not validate every individual estimate.

Tests use individual numerical facts from the [ESA Gaia Archive](https://gea.esac.esa.int/archive/),
`public.hipparcos` (ESA 1997, V and spectral type) and
`public.hipparcos_newreduction` (van Leeuwen 2007, astrometry). Advance
ICRS directions from J1991.25 by proper motion, including the cos δ factor.
Use a 20 arcsec bound for the sampled directions given discrepancies for
high proper motion stars. Allow 0.00017 ly for distance rounding and 0.0005
mag for absolute magnitude. Alpha Centauri B uses A's parallax (754.81 mas)
to test the shared HYG distance. B's individual fit gives 796.92 ± 25.90 mas.
HIP 375 illustrates a doubtful distance (34.52 ± 30.08 mas).
