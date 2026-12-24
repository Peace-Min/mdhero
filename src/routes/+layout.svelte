<script lang="ts">
  import "../app.css";
  import { onMount } from "svelte";
  import { get } from "svelte/store";
  import { initThemeListener } from "$lib/stores/theme";
  import { settings } from "$lib/stores/settings";
  import { blockWebImages } from "$lib/utils/web-images";
  // Runs locale detection and sets <html lang> before the first render.
  import "$lib/i18n";

  // Before the first render, so no document gets to load one.
  if (!get(settings).loadWebImages) blockWebImages();

  onMount(() => {
    initThemeListener();
  });
</script>

<slot />
