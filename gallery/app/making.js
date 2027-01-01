export const MADE = {
  'storm-lighthouse': {
    prompt:
      'Write your own engine for a photorealistic three-shot film running live in the browser at 60 frames per second, building every model yourself. A stone lighthouse stands on a grass-topped headland of basalt columns in a North Atlantic storm. Send long breakers across the sea. Simulate each crash as millions of water particles that fall under real gravity and end in thin mist. Let thin streams drain over wet rock. Study real coasts, use low sunlight under dark clouds, path-trace the light on the headland and spray, and stream in finer detail up close.',
    steps: [
      {
        title: 'Water that moves like liquid',
        feedback:
          'Now it just kinda looks like a bunch of rectangles with textures and physics. We need an actual particle system.',
        quote: true,
        change:
          'The first crashing wave became a simulation of six million particles, bursting off the rock and falling back.',
        thumb: 'app/making/step-8e5fa380b62598bf.webp',
      },
      {
        title: 'Long breakers roll in',
        feedback: 'there is like this really weird rotation of the water...',
        quote: true,
        change: 'The new sea of long, travelling breakers was kept, and the odd twisting near the rocks was calmed.',
        thumb: 'app/making/step-3fdaeabe790e7458.webp',
      },
      {
        title: 'A grass-topped headland',
        feedback: "The rocks just don't look realistic enough.",
        quote: true,
        change: 'A broad basalt headland with a grassy top, chosen over another design, replaced the low, dark islet.',
        thumb: 'app/making/step-df5772222af56c55.webp',
      },
      {
        title: 'Splashes fade into mist',
        feedback: 'Have the splashes disperse into finer mist at the end.',
        change: 'Falling water now breaks into fine drops and drifts off as a thin, see-through mist.',
        thumb: 'app/making/step-8e2638b9d427a59f.webp',
      },
      {
        title: 'Clear streams over wet rock',
        feedback: 'The splash in the cove is not bad. Make the runoff see-through and the rocks wet.',
        change: 'Water drains away in separate, clearer streams, and the rock looks wet wherever it flowed.',
        thumb: 'app/making/step-be25c6f6648ce72f.webp',
      },
      {
        title: 'Deeper carving in stone',
        change: 'Ledges and clefts were cut into the cliff, and the tower gained carved stonework and an arcade.',
        thumb: 'app/making/step-ed4d822b4ee741b7.webp',
      },
      {
        title: 'One light across the headland',
        change:
          'Path-traced light replaced painted shading on the headland. It bounces between cliffs and foam and passes through the spray.',
        thumb: 'app/making/step-a90b8fd5f43cf7a9.webp',
      },
      {
        title: 'Basalt columns and clumped turf',
        feedback: 'Give every scene richer textures that load in as the camera draws near.',
        scope: 'all',
        change:
          'Straight basalt columns mark the cliffs. Up close, turf shows clumps of grass and stonework gains chipped, beveled edges.',
        thumb: 'app/making/step-821cc3c24598d25a.webp',
      },
    ],
  },
  'fox-first-light': {
    prompt:
      'Stage a red fox hunt at dawn in a snowy birch wood above a deep conifer valley, backed by separate peaks glowing rose-gold. Run it live in the browser at 60 frames per second on your own engine. Model everything from scratch using real photos. Exaggerate a pounce based on fox footage. Build the head from the skull out under a deep russet coat. Sink the fox into deep snow, simulate paw prints and the broken snow after the dive, and add breath vapor, wind-cut snow and finely textured peeling bark. Path-trace the bounce light.',
    steps: [
      {
        title: 'A bolder pounce',
        feedback: 'this isnt bad, could do with a bit more exaggeration',
        quote: true,
        change:
          'The fox took on a far bolder performance, pouncing nearly twice as far while its body squashes and stretches.',
        thumb: 'app/making/step-1033c07be8bf0eb3.webp',
      },
      {
        title: 'Mountains with presence',
        feedback: "the mountains in the background, don't look impressive enough.",
        quote: true,
        change:
          'The earlier range was rebuilt around one dominant peak, giving the wide view a much greater sense of scale.',
        thumb: 'app/making/step-25dbfd8eab9c0219.webp',
      },
      {
        title: 'Depth behind the fox',
        feedback: "there's something about the way the background looks, that makes it look like it's a flat wall",
        quote: true,
        change:
          'The land was reshaped so snowy ground runs back between groups of birches and the valley opens into the distance.',
        thumb: 'app/making/step-e10f990b55af9246.webp',
      },
      {
        title: 'Back to the hunt',
        feedback:
          'I never asked for story differences anyway. I just wanted the visuals to be bumped up to an insane level.',
        quote: true,
        change:
          'Added stories were dropped. The original hunt returned with closer shots, warmer sunlight and deeper blue shadows.',
        thumb: 'app/making/step-e61a32877b026e40.webp',
      },
      {
        title: 'Deep, soft snow',
        feedback: 'The snow needs a lot of work... needs to look more powdery.',
        quote: true,
        change: "The snow grew deeper and gathered into soft mounds, so the fox's legs now sink in as it walks.",
        thumb: 'app/making/step-0c9f5165bc40c3eb.webp',
      },
      {
        title: 'A truer fox face',
        feedback: 'the modeling of the fox is not good enough. The face is not really fox-like.',
        quote: true,
        change: 'The head was rebuilt outward from a fox skull and given a new deep russet winter coat.',
        thumb: 'app/making/step-d913353a0d715b2c.webp',
      },
      {
        title: 'Peaks above a layered valley',
        feedback: 'I think this one just needs like a overall visual quality boost as well.',
        quote: true,
        change:
          'Separate rose-gold peaks now rise at different depths, above overlapping forested ridges that step down into the valley.',
        thumb: 'app/making/step-94444f6980510612.webp',
      },
      {
        title: 'Sharper bark and snow',
        feedback: 'Make the bark and snow textures sharper.',
        change:
          'Bark gained crisp marks and peeling strips, and snow gained wind-cut ridges. Finer detail streams in up close.',
        thumb: 'app/making/step-225894c7c7f93883.webp',
      },
      {
        title: 'A deep forest below',
        feedback: 'still think the mid ground could look better',
        quote: true,
        change:
          'About 36,000 spruce and fir now fill the valley, broken by slide paths and gullies over ridged, rocky slopes.',
        thumb: 'app/making/step-15eee455bf2cd882.webp',
      },
      {
        title: 'Warm bounce off the snow',
        feedback: 'Give all our scenes a fast form of path-traced lighting.',
        scope: 'all',
        change: 'Low sun crosses the snow in long bands. Traced light bounced off it warms the fox and nearby trunks.',
        thumb: 'app/making/step-a3b3c317a03e0965.webp',
      },
      {
        title: 'Broken snow, modeled trees',
        change:
          'Simulated snow heaps and scatters in clods after the dive. Close views gain modeled spruce needles, bark and splinters.',
        thumb: 'app/making/step-3ddfc1ff6a01a96a.webp',
      },
    ],
  },
  'neon-night-market': {
    prompt:
      'Fill a cluttered night-market food stall with jars, bottles, hanging pans and steamers, all modeled from scratch in your own engine and running live in the browser at 60 frames per second. Study real photos, drape cloth and cables with physics, and add scorch, soot and grease. Pile fresh vegetables on the counters. Over sauce-browned noodles in a wok, simulate rising steam and a burst of flame that lights the worn steel. Path-trace strong warm lamplight against deep blue shade, with colored light on the shelves, and add finer grain, weave and veins up close.',
    steps: [
      {
        title: 'A worn, irregular stall',
        feedback: 'Everything is too perfect. And everything is too rectangular... real life does not look like this.',
        quote: true,
        change:
          'A worn stall replaced the boxy set, with a sagging tarp, loose cables, dented pots and scorch near the burner.',
        thumb: 'app/making/step-ba1890409cc4eda5.webp',
      },
      {
        title: 'Stocked from shelf to counter',
        feedback: 'more detail... we can add even more detail... directionally good.',
        quote: true,
        change:
          'The fuller of two stalls was kept and filled out to about 1,700 objects, with fresh produce across the counters.',
        thumb: 'app/making/step-7fe7f26e25be54c3.webp',
      },
      {
        title: 'Richer noodles, fire and steel',
        feedback: 'Trying something different means better visual effects and higher quality in the same scene.',
        scope: 'all',
        change:
          'New effects in the same stall brought sauce-browned noodles, a fuller flame and worn steel that catches the firelight.',
        thumb: 'app/making/step-0406efe8476ae81f.webp',
      },
      {
        title: 'Room for each bok choy',
        feedback: 'The bok choy leaves and stalks cut through each other. Fix that and finish the scene.',
        change:
          'Sixteen tangled heads of bok choy became six, spaced so each rests cleanly on the tray or the heads below.',
        thumb: 'app/making/step-ec49b193aab3ba46.webp',
      },
      {
        title: 'Warm light, cool shade',
        feedback: 'Bring traced, bouncing light to the scenes, fast enough to run live.',
        scope: 'all',
        change:
          'Warm light now pools over the wok against cooler shade and bounces through the stall, and firelight casts soft shadows.',
        thumb: 'app/making/step-2d5d8942559c7651.webp',
      },
      {
        title: 'Shadows that anchor things',
        feedback: 'This is nice. I like this one. I think the shadows could be better too.',
        quote: true,
        change:
          'Eggs, bowls and jars began to cast defined shadows in one direction, dark and sharp where they touched the counter.',
        thumb: 'app/making/step-54de6e6f792910ed.webp',
      },
      {
        title: 'Bolder light, path traced',
        change:
          'Warm lamplight stands against deep blue, colored light falls on the shelves, and firelight spreads across the stall.',
        thumb: 'app/making/step-52e55d952c3a115d.webp',
      },
      {
        title: 'Grain, weave and veins',
        change:
          'Up close, timber shows open grain, basket cane is grooved, sacking shows its weave, and leaves gain finer veins.',
        thumb: 'app/making/step-736ba68bb8d35983.webp',
      },
    ],
  },
  'glass-conservatory': {
    prompt:
      'Inside a Victorian iron-and-glass conservatory, pack palms, ferns, vines and flowers from floor to roof. Run it live in the browser at 60 frames per second, in your own engine with everything modeled from scratch. Grow a leafy canopy, let low, warm sun and light shafts through gaps in its shade, and path-trace the bounce light. Build worn walls from separate bricks and stream in finer textures up close. Simulate a fountain pour, a fig dropping through ferns and a flower dipping under a butterfly. Stir the leaves with gentle air.',
    steps: [
      {
        title: 'A fig falls through ferns',
        feedback: 'The leaf falling onto the foliage looks very artificial.',
        change:
          'A ripe fig took its place. Simulated physics carries it from a springing twig down through two bending fern fronds.',
        thumb: 'app/making/step-64a77c97568df195.webp',
      },
      {
        title: 'Brick with real depth',
        feedback: 'the brick on the walls look too perfect. The brick on the ground looks a bit too perfect.',
        quote: true,
        change:
          'About 2,600 separately modeled bricks, chipped and uneven, now form the wall above a settled herringbone floor.',
        thumb: 'app/making/step-4e4a56bd0f499d7e.webp',
      },
      {
        title: 'Soft light under leaves',
        feedback: "the lighting looks softer. That's the kind of vibe you want in a scene like this.",
        quote: true,
        after: true,
        change: 'A full canopy shaded most of the glasshouse, and a few openings let soft pools of sunlight through.',
        thumb: 'app/making/step-010f935b2654f05b.webp',
      },
      {
        title: 'A gentler breeze',
        feedback: 'Use the gentle breeze, toned down a little.',
        change:
          'Moving air now stirs leaves, lily pads and sun flecks, with about a fifth less motion than first shown.',
        thumb: 'app/making/step-3f9e84fd47bee5be.webp',
      },
      {
        title: 'A fuller fountain pour',
        feedback: 'Go with the medium pour, between the thin stream and the heavier ones.',
        change: 'Simulated water now leaves the spout clear, breaks into froth and churns the pond below.',
        thumb: 'app/making/step-dfc7e6a0328a628b.webp',
      },
      {
        title: 'Low sun through the leaves',
        change:
          'A lower, warmer sun glows through the leaves, and path-traced light bounces off brick, clay and paving.',
        thumb: 'app/making/step-48ec30cbc9b0781a.webp',
      },
      {
        title: 'Mossy flagstones, veined leaves',
        feedback: 'Make textures across all scenes far more detailed and bring in the finest dynamically.',
        scope: 'all',
        change:
          'Each flagstone gained its own tone and wear, with moss along the joints. Leaves gained clearer veins and waxy sheen.',
        thumb: 'app/making/step-2af67251afd609a3.webp',
      },
    ],
  },
  watchmaker: {
    prompt:
      'Set a running mechanical watch on a workbench in late sun. Write your own engine to show it live in the browser at 60 frames per second, and make every model from scratch. Layer brass gears, ruby jewels and springs beneath broad gilded bridges. Drive the ticking with simulated physics and show one close-up in slow motion with shallow focus. Fill the workshop with clocks, group tools by job on worn wood, and stream in finer textures and geometry up close. Path-trace the light that bounces through the room.',
    steps: [
      {
        title: 'Physics behind every tick',
        feedback: 'There needs to be some physicality to these scenes.',
        quote: true,
        scope: 'all',
        change:
          'Simulated physics took over the watch mechanism, driving the swing of its balance and each step of its wheels.',
        thumb: 'app/making/step-96a44469511a79f4.webp',
      },
      {
        title: 'Into the late sun',
        change:
          'The scene moved from midnight to late sun, with low light casting long window shadows across the bench.',
        thumb: 'app/making/step-acca4533b472322c.webp',
      },
      {
        title: 'Years of wear',
        feedback:
          'lots and lots more detail. Texture, little scratches, you know, study real world materials, photographs, videos.',
        quote: true,
        scope: 'all',
        change: 'Real photos guided the knife cuts, gouges and oil stains added to the bench wood where work happens.',
        thumb: 'app/making/step-a37d57f7c1766cbf.webp',
      },
      {
        title: 'A richer workshop',
        change:
          'The workshop was rebuilt with a garden outside and hundreds of tools and parts grouped by job on the bench.',
        thumb: 'app/making/step-bde61831643d433a.webp',
      },
      {
        title: 'Sturdier bridges over the gears',
        change:
          'Four broad, screw-anchored bridges replaced the thin openwork inside the watch, and its ticking wheel became dark polished steel.',
        thumb: 'app/making/step-b53d6215524171f1.webp',
      },
      {
        title: 'Finer detail up close',
        feedback: 'Every scene should have detail that adapts to how close the camera gets.',
        scope: 'all',
        change:
          'Close-ups gained deeper jewel settings and beveled bridges. The mat got a stitched hem and the tools a ridged texture.',
        thumb: 'app/making/step-0f480861c7b76547.webp',
      },
      {
        title: 'Light traced through the workshop',
        feedback: 'Is this actually global illumination slash ray tracing or path tracing?',
        quote: true,
        change:
          'Bounced light is now path traced through the workshop, and the waxed bench and watch parts mirror their surroundings.',
        thumb: 'app/making/step-9197564c0a01256e.webp',
      },
      {
        title: 'Grain, fibres and brushed metal',
        feedback: 'These textures look excellent. Push them further, stream them in, and do the same for geometry.',
        scope: 'all',
        change:
          'Wood grain, wool fibres and brushed metal now sharpen up close, and gears, clocks and twine gain finer modeled form.',
        thumb: 'app/making/step-9312c6c10ea2f6d7.webp',
      },
    ],
  },
  'caldera-wyrm': {
    prompt:
      "Build a photorealistic 30-second film in your own engine, live in the browser at 60 frames per second, with every model made from scratch. A giant dragon circles an erupting volcano, lands on a crag and takes off. Shape a natural landscape with crusted lava. Base the dragon's moves on bird footage, exaggerate them for weight and add real physics on impact. Use pines and birds for scale, drifting smoke with sunlight through it, and detailed scales and rock up close.",
    steps: [
      {
        title: 'A wilder landscape',
        feedback: "the modeling and the texturing makes it look real, sort of, but the layout doesn't look organic.",
        quote: true,
        change:
          'The world was rebuilt from a sequence of geological events, with a fractured perch above a braided lava river.',
        thumb: 'app/making/step-a0908159815bd795.webp',
      },
      {
        title: 'Weight in every move',
        feedback: "It's very artificial. There's like no weight. It's not dynamic.",
        quote: true,
        change:
          'Guided by bird footage, the dragon now lands hard and launches explosively, its body squashing and stretching.',
        thumb: 'app/making/step-585048fcbdcdb28c.webp',
      },
      {
        title: 'Showing its true size',
        feedback: 'slower would match more if it was a larger dragon i think',
        quote: true,
        change: "The slower wingbeat stayed, and a forest and scattering birds were added to show the dragon's size.",
        thumb: 'app/making/step-dbebd0790d8145b1.webp',
      },
      {
        title: 'Sunlight through smoke',
        feedback: 'the sun should be poking through it, you know? Like, the light shafts should come through it.',
        quote: true,
        change: 'The smoke became a drifting plume, with sunlight passing through and beams falling through its gaps.',
        thumb: 'app/making/step-098b5ff7ec190b67.webp',
      },
      {
        title: 'Rock carved deeper',
        feedback: 'Yeah, this is really good. Ship this one. And mark as done.',
        quote: true,
        after: true,
        change: 'Outcrops, ledges and a broken crest were sculpted into the volcano, and the dragon got a bolder face.',
        thumb: 'app/making/step-3616ce9f692313ed.webp',
      },
      {
        title: 'Wings clear of the body',
        feedback:
          "Maybe we need like some physics thing to check for collisions and then deform stuff. I think we need like a proper physics engine that we can share among all of the engines that everyone's built.",
        quote: true,
        scope: 'all',
        change:
          'A shared collision solver keeps the open wings clear. Their inner membrane drapes over the legs and avoids the tail.',
        thumb: 'app/making/step-89744112a1ad2687.webp',
      },
      {
        title: 'Sharper scales and fractured rock',
        feedback: 'close-ups should use much more of the polygon budget.',
        quote: true,
        scope: 'all',
        change:
          'The hide gained raised scales and plates, with about ten times the geometry up close. Rock gained finer fractures.',
        thumb: 'app/making/step-dfe78592a932df80.webp',
      },
    ],
  },
  'manta-reef': {
    prompt:
      'Build a photorealistic underwater scene in your own engine, live in the browser at 60 frames per second, with every model made from scratch. Three manta rays sweep through a deep coral canyon in broad, banked turns, driven by simulated swimming with wingbeats from real mantas. Cover the walls with dense coral in natural colors. Add rippling light, soft sunbeams, light haze and path-traced bounce light. Send a surge through the canyon that sways sea fans and carries schools of fish. Study real reef photos and stream in finer coral and skin detail up close.',
    steps: [
      {
        title: 'Learning from real reefs',
        feedback: 'Look beyond research papers and use real photos and videos as reference.',
        scope: 'all',
        change: 'Reef photos guided bluer water, softer sunbeams and broad patches of merged coral.',
        thumb: 'app/making/step-af8e76e4443a9828.webp',
      },
      {
        title: 'Into a deeper canyon',
        feedback: 'Please be 100x more ambitious.',
        quote: true,
        scope: 'all',
        change: 'Tall coral walls rose around the reef, forming a deep canyon that recedes into the distance.',
        thumb: 'app/making/step-256d3a09a5b73262.webp',
      },
      {
        title: 'Swimming that flows',
        feedback:
          'it looks like the movement is going in a linear line... just following a path in line... very, very artificial looking.',
        quote: true,
        change: 'Simulated swimming now carries each manta through broad, steeply banked turns.',
        thumb: 'app/making/step-67b24712e2e733f7.webp',
      },
      {
        title: 'Just enough haze',
        feedback: "I think we don't have to overdo the haze.",
        quote: true,
        change: 'Of two hazy versions, the canyon kept the lighter one. Reef, fish and mantas all fade into it.',
        thumb: 'app/making/step-7e2dc98e599bb424.webp',
      },
      {
        title: 'Detail that eases in',
        feedback: 'The switches in detail are too obvious. Make them much more subtle.',
        change: 'Dense coral near the camera now gains its detail gradually, in small patches.',
        thumb: 'app/making/step-770e3d70c77eeb6b.webp',
      },
      {
        title: 'A surge through the canyon',
        feedback: 'Yep, this is good.',
        quote: true,
        after: true,
        change:
          'A simulated surge now pushes through the canyon, swaying sea fans and soft coral and carrying schools of fish.',
        thumb: 'app/making/step-08c7a1367dd325a6.webp',
      },
      {
        title: 'Light bouncing through the reef',
        feedback:
          'I generally want global illumination slash ray tracing, path tracing on all our scenes. Highly performant versions of it, of course.',
        quote: true,
        scope: 'all',
        change:
          "Bounced light and soft shade are path traced through the reef, and sunlight off the sand lights the mantas' bellies.",
        thumb: 'app/making/step-7b3541e34c61be4e.webp',
      },
      {
        title: 'Each colony its own pattern',
        feedback: 'Push texture detail much further everywhere, streaming it in as needed.',
        scope: 'all',
        change:
          'Each coral colony gained its own growth pattern and finer relief up close. Mantas gained crisper markings and finer skin.',
        thumb: 'app/making/step-6832f8fffa601a78.webp',
      },
    ],
  },
  'orbital-foundry': {
    prompt:
      'Create a photorealistic 40-second film on a faithful Starship above Earth, live in the browser near 60 frames per second. Use your own engine and models, with denser geometry up close. Outside, three astronauts stow a soft bag and recover a failed battery, moving slowly with real momentum. Inside the cargo bay, two astronauts fit a gold-foil satellite. Use closed helmets and stitched, woven suits with bold seams and folds. Keep the hull clean: dull satin steel, distinct welds, heat-shield tiles. Match Earth to orbital photos. Path-trace the bounce light and keep the bay dark.',
    steps: [
      {
        title: 'A crew on Starship',
        feedback: 'go with some completely new designs, like, make it like a starship',
        quote: true,
        change:
          'A faithful Starship above Earth replaced the old shipyard, with astronauts working outside in closed helmets.',
        thumb: 'app/making/step-c18e251874849bd7.webp',
      },
      {
        title: 'Detail in the surface',
        feedback:
          'add more detail... not unnecessary embellishments on the spaceship, but detail in texturing, in subtle details.',
        quote: true,
        change:
          'The hull stayed clean, and its welds, heat-shield tiles and weathering were modeled on real photos of Starship.',
        thumb: 'app/making/step-a80df5df559b8fc9.webp',
      },
      {
        title: 'Slower and farther out',
        feedback:
          'This is good. Make the metal duller like in real footage, slow the weightless motion and move Earth farther away.',
        change:
          'The glide slowed to a third of its speed, steel took a dull satin finish and Earth moved farther below.',
        thumb: 'app/making/step-cf3a071993919e6e.webp',
      },
      {
        title: 'Matching the real Earth',
        feedback: 'I think as long as it looks realistic, like what does the real earth look like? Just match that.',
        quote: true,
        change:
          "Measured against real orbital photos, Earth's clouds gathered into broader masses over a darker sea with less haze.",
        thumb: 'app/making/step-99bd9f44d47c4372.webp',
      },
      {
        title: 'Deeper folds up close',
        feedback: 'Looks good.',
        quote: true,
        after: true,
        change:
          'Suits and the stowage bag gained deeper folds, interiors gained structure, and nearby heat-shield tiles became separate slabs.',
        thumb: 'app/making/step-8d2c8cd3e679e5e0.webp',
      },
      {
        title: 'Inside the cargo bay',
        feedback: 'maybe we can add back the interior scene, which has like way more stuff in it.',
        quote: true,
        change:
          'The film cuts inside, where two astronauts fit a satellite. Spacesuits gained finer woven fabric, stitching and embroidered patches.',
        thumb: 'app/making/step-cb843e5622e2ea59.webp',
      },
      {
        title: 'Less clipping throughout',
        feedback:
          "Excellent, but watch out for clipping. Like the, the patch on this guy's shoulder is clipping through his arm.",
        quote: true,
        change:
          'Shoulder patches now sit flush, and gloves, arms, tools, tethers and cargo pass through nearby surfaces far less often.',
        thumb: 'app/making/step-963e203273b19d0b.webp',
      },
      {
        title: 'Bolder welds and folds',
        feedback: 'we can really bump up the textures',
        quote: true,
        scope: 'all',
        change:
          'Outside, welds on the hull stand out, and suits, packs and cargo show bolder seams, puckers and folds.',
        thumb: 'app/making/step-1d63c04c443400fd.webp',
      },
      {
        title: 'Traced light, dark recesses',
        feedback: 'I actually like the earlier interior. The other ones just seem very washed out, like the lighting.',
        quote: true,
        change:
          'Path-traced light kept the bay dark, with deeper recesses and more shape on the crew under its floodlights.',
        thumb: 'app/making/step-bfb49e67ac151e43.webp',
      },
      {
        title: 'Denser models in close-ups',
        feedback: 'Just remember to bump up the texturing, high resolution, and the modeling too.',
        quote: true,
        change:
          'Close-ups show nearly eight times the geometry. Suits gained modeled folds, and bay metal and foil gained sharper textures.',
        thumb: 'app/making/step-6290a627ef6f392d.webp',
      },
    ],
  },
  'iron-horse-pass': {
    prompt:
      'Send a steam locomotive and its weathered supply train through a wide, photorealistic alpine valley in autumn, seen from high, angled viewpoints. Make every model from scratch in your own engine, live in the browser at 60 frames per second. Cross a curved stone viaduct, then an aged timber arch over a deep gorge and a two-tier simulated waterfall. Study real photos for granite cliffs and golden larches. Path-trace warm bounce from pools of sunlight between cloud shadows, add valley mist, give the smoke large shaded billows and drive slipping wheels with physics.',
    steps: [
      {
        title: 'Smoke with shape and shade',
        feedback:
          "It's too white and too uniform in color, light doesn't pass through it, it doesn't dissipate, and it's too thick and contiguous.",
        quote: true,
        change: 'The plume became a chain of shaded billows that breaks apart as it drifts downwind.',
        thumb: 'app/making/step-8254de6d91c6440a.webp',
      },
      {
        title: 'A valley that feels vast',
        feedback: "there's not a good sense of scale here",
        quote: true,
        change: 'A deep glacial valley opened between high rock walls, crossed by a tall timber trestle.',
        thumb: 'app/making/step-1c461540097e55a0.webp',
      },
      {
        title: 'Across a stone viaduct',
        feedback: 'Directionally right. But, keep cooking. Hard.',
        quote: true,
        after: true,
        change: 'A curved stone viaduct now carries the train above a deep river valley leading back to the peaks.',
        thumb: 'app/making/step-d7517bc5763b238b.webp',
      },
      {
        title: 'Taller crag, deeper gorge',
        feedback: 'The taller crag is best. The deeper gorge is good too.',
        change: 'One landscape joined both: a tall granite crag rising over a deeper gorge with a second waterfall.',
        thumb: 'app/making/step-524b491e383ea5dd.webp',
      },
      {
        title: 'Decades of weather on timber',
        feedback: 'The bridge wood looks too perfect. Give it some age.',
        change:
          'Simulated decades of aging left soot under the deck, damp and moss near the falls, and patches of repairs.',
        thumb: 'app/making/step-d56497a15e1fec5e.webp',
      },
      {
        title: 'Waterfalls that truly flow',
        feedback: 'Hold off on finishing until the simulated waterfalls and finer detail are in.',
        change:
          'Both waterfalls became simulated liquid with churn at their foot, and broad, broken masses sharpened the cliffs.',
        thumb: 'app/making/step-6127bfefcd5d287e.webp',
      },
      {
        title: 'Sun through broken cloud',
        feedback: 'see if you can do anything subtle that just makes the overall look nicer.',
        quote: true,
        change:
          'Cloud shadows and pools of sunlight shaped the land, granite looked calmer, and wisps peeled off the smoke.',
        thumb: 'app/making/step-8e07aa2fb5bf0eef.webp',
      },
      {
        title: 'A wider country',
        feedback: "everything's almost like too compact.",
        quote: true,
        change:
          'The valley and gorge widened, the peaks moved farther back, and most shots now look down from higher, angled viewpoints.',
        thumb: 'app/making/step-e4b1ce458f3312eb.webp',
      },
      {
        title: 'Warm bounce under the bridges',
        feedback: 'Path-trace the light in every scene, and keep it fast.',
        scope: 'all',
        change:
          'Sunlight shifted beside the bridges, and path-traced bounce now warms the viaduct arches, trestle timbers and engine wheels.',
        thumb: 'app/making/step-ece2461cfa718515.webp',
      },
    ],
  },
  vaderskar: {
    prompt:
      'Recreate Väderskär, a real Swedish fishing island, as a photorealistic 34-second tour running live in the browser in your own engine. Take the coastline from open map data and trace buildings, jetties and woods from aerial photos. Light every shot with one low sun under a deep blue sky, and path-trace the light bouncing between walls and rock. Grow a meadow of individual grass blades, carve lichen-covered granite, set moored boats rocking, and step inside the painted chapel, lit through its windows, with finer wood and paint detail up close.',
    steps: [
      {
        title: 'Learning from the real island',
        feedback: 'Build from real photos and videos of Väderskär.',
        change: 'Houses, jetties and paths were traced from aerial imagery, with real photos guiding close-up detail.',
        thumb: 'app/making/step-562ca80e05914394.webp',
      },
      {
        title: 'Richer surfaces everywhere',
        feedback: 'be 100x more ambitious with the visual quality and the details. Make it photorealistic.',
        quote: true,
        change:
          'Granite gained joints and lichen, tree crowns were built from single leaves, and each wall got its own weathering.',
        thumb: 'app/making/step-9ec7d60b71022226.webp',
      },
      {
        title: 'Meadow and rock up front',
        feedback: 'Textures and foliage and vegetation and the rocks need a lot more work.',
        quote: true,
        change:
          'New shots filled the frame with sculpted granite and tall, unbroken meadow grass dotted with wildflowers.',
        thumb: 'app/making/step-c5cbb687ff5a6ae4.webp',
      },
      {
        title: 'Daylight inside the chapel',
        feedback: 'The shadows are not good. Needs more detail, I think. And the lighting needs to be better as well.',
        quote: true,
        change: 'All light now enters through the windows and door, casting soft shadows on worn floorboards and pews.',
        thumb: 'app/making/step-eb19418847781acb.webp',
      },
      {
        title: 'Touring the whole island',
        feedback: 'Extend these shots, give the flat distant water more life and make the boats bob.',
        change:
          'Three shots grew into seven under the same sun, with livelier distant waves and boats rocking at their moorings.',
        thumb: 'app/making/step-88c7bd590722b2db.webp',
      },
      {
        title: 'Warmer bounced sunlight',
        feedback: 'Go with the stronger bounced sunlight.',
        after: true,
        change:
          'Sunlight began to bounce between surfaces, warming the shadows and spilling red from the walls onto nearby rock.',
        thumb: 'app/making/step-7a7be5c2e9091fa5.webp',
      },
      {
        title: 'Long shadows at low sun',
        feedback: 'All the scenes should have path-traced light that runs efficiently.',
        scope: 'all',
        change:
          'A lower sun doubles the shadows, path-traced light bounces between walls and rock, and the chapel floor mirrors the altar.',
        thumb: 'app/making/step-43570d33d084b6de.webp',
      },
      {
        title: 'Worn wood inside the chapel',
        change:
          'Chapel pews gained chipped paint and floorboards their own grain. Outside, granite and red buildings show more weathering.',
        thumb: 'app/making/step-c77c7f2d66b8a71d.webp',
      },
    ],
    credits: [
      {
        by: '© OpenStreetMap contributors',
        sources: [{ name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' }],
        license: { name: 'Open Database License (ODbL) 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/' },
        modified: 'Modified: the coastline and lighthouse position were used to shape the island.',
        badge: true,
      },
      {
        by: 'Contains modified Copernicus Sentinel data 2024 and 2026',
        sources: [{ name: 'Copernicus Data Space Ecosystem', url: 'https://dataspace.copernicus.eu/' }],
        license: {
          name: 'Copernicus Sentinel data legal notice',
          url: 'https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice',
        },
        modified: 'Modified: Sentinel-2 imagery guided distant islands and land cover.',
      },
      {
        by: 'Datakälla Lantmäteriets Min karta, © Lantmäteriet',
        sources: [{ name: 'Lantmäteriets Min karta', url: 'https://minkarta.lantmateriet.se/' }],
        license: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
        modified:
          'Informationen har bearbetats. Modified: buildings, jetties, paths, tree stands and terrain were traced from the 2025 orthophoto and maps.',
      },
      {
        by: 'Liselotte Jumme, Kalmar läns museum / Riksantikvarieämbetet (Bebyggelseregistret), 2006',
        sources: [
          { name: 'Baptism', url: 'https://pub.raa.se/visa/dokumentation/c017f8f2-67c3-462c-b7b6-242d20dd99f5' },
          { name: 'Crucifixion', url: 'https://pub.raa.se/visa/dokumentation/2c79bdfc-5644-4b0b-8211-472a4bd6930e' },
          {
            name: 'Chapel looking east',
            url: 'https://pub.raa.se/visa/dokumentation/071f10f3-c45c-47da-9872-2bb6ec6a65f6',
          },
          {
            name: 'Chapel looking northwest',
            url: 'https://pub.raa.se/visa/dokumentation/878fe8f1-9c19-4c38-badb-166912eb14a7',
          },
        ],
        license: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
        modified:
          'Modified: some outlines and the layout of the chapel paintings were traced from these photos and redrawn.',
      },
      {
        by: 'Liselotte Jumme, Kalmar läns museum / Riksantikvarieämbetet (Bebyggelseregistret), 2006',
        sources: [
          {
            name: 'Chapel entrance',
            url: 'https://pub.raa.se/visa/dokumentation/047e4874-5828-490d-aae0-6e4076e7920c',
          },
          {
            name: 'Chapel north side',
            url: 'https://pub.raa.se/visa/dokumentation/d7859572-c445-424a-bf36-032fb6c857a8',
          },
        ],
        license: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
        modified: 'Adapted: these photos guided the windows, siding and roof of the chapel model.',
      },
      {
        by: 'Jan Norrman, Riksantikvarieämbetet, 1994 and 1997',
        sources: [
          {
            name: 'Village from the southeast',
            url: 'https://pub.raa.se/visa/dokumentation/67e91f8a-2d8e-419b-82fc-79d909aa3b86',
          },
          {
            name: 'Island from the northwest',
            url: 'https://pub.raa.se/visa/dokumentation/e50b05e9-144f-4ad7-aa72-55e1fd4ab6f8',
          },
          {
            name: 'Island from the south',
            url: 'https://pub.raa.se/visa/dokumentation/a9927265-3a85-4384-a4ec-51844df0491b',
          },
          {
            name: 'Wider view from the south',
            url: 'https://pub.raa.se/visa/dokumentation/1e7e303c-fb21-4f1d-a13b-22ca01cc8d53',
          },
          {
            name: 'Village from the northeast',
            url: 'https://pub.raa.se/visa/dokumentation/af43b36f-15c8-478b-928a-341f62640155',
          },
          {
            name: 'Wider view from the northeast',
            url: 'https://pub.raa.se/visa/dokumentation/a64dab98-0bf4-4256-afc6-ac9c30c42b3c',
          },
        ],
        license: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
        modified: 'Adapted: these aerial photos guided details of the buildings, rock and vegetation.',
      },
    ],
  },
};
