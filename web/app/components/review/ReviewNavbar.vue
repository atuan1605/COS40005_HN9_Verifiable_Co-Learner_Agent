<script setup lang="ts">
import AdminHeader from '~/components/admin/AdminHeader.vue'
import LecturerHeader from '~/components/lecturer/LecturerHeader.vue'
import { reviewOrigin } from '~/lecturer/place'

// The navy navbar of the Staff review pages (the review, its Knowledge Tracing and its
// conversations), so a reader can switch sections without going Back first. A product owner gets
// the administrator's header; a lecturer gets the lecturer's, with the tab they came from marked
// and their filters kept on its tab links. It pins at the page's --pinned-header-height and
// says when its phone menu opens, so the page can make what is under it inert.
const emit = defineEmits<{ menu: [open: boolean] }>()
const route = useRoute()
const productOwner = useProductOwner()
const origin = computed(() => reviewOrigin(route.query.from))
</script>

<template>
  <AdminHeader v-if="productOwner" @menu="emit('menu', $event)" />
  <LecturerHeader v-else :tab="origin.tab" :filters="origin.filters" within @menu="emit('menu', $event)" />
</template>
