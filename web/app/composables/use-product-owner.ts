import { isProductOwner } from '~/staff/landing'

// Whether the signed-in reader is a product owner, so a Staff review page shows the
// administrator's navbar and Back link instead of the lecturer's. It is false until the role
// arrives in the browser; the role is asked once per visit, however many callers need it.
export function useProductOwner() {
  const owner = useState('staff-product-owner', () => false)
  const asked = useState('staff-product-owner-asked', () => false)
  onMounted(async () => {
    if (asked.value) return
    asked.value = true
    // Naming the one route this call uses keeps TypeScript's route comparison small.
    const role = (url: string) => $fetch(url as '/api/staff-role')
    owner.value = await isProductOwner(role)
  })
  return owner
}
