function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex]
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + substitutionCost,
      )
    }
    previous = current
  }

  return previous[right.length]
}

function wordMatchScore(queryWord, candidateWord) {
  if (queryWord === candidateWord) return 100
  if (candidateWord.startsWith(queryWord)) return 84
  if (candidateWord.includes(queryWord)) return 76
  if (queryWord.startsWith(candidateWord)) return 72
  if (Math.min(queryWord.length, candidateWord.length) < 3) return 0

  const longestLength = Math.max(queryWord.length, candidateWord.length)
  const maxDistance = longestLength <= 4 ? 1 : longestLength <= 8 ? 2 : 3
  const distance = editDistance(queryWord, candidateWord)
  if (distance > maxDistance) return 0
  return Math.max(0, 75 - distance * 10 - Math.abs(queryWord.length - candidateWord.length) * 2)
}

function productMatchScore(product, query) {
  const name = normalizeText(product.name)
  const category = normalizeText(product.category)
  const combined = `${name} ${category}`.trim()
  if (combined.includes(query)) return 110

  const nameWords = name.split(' ')
  const categoryWords = category.split(' ')
  const queryWords = query.split(' ')
  let total = 0

  for (const queryWord of queryWords) {
    const nameScore = Math.max(0, ...nameWords.map((word) => wordMatchScore(queryWord, word)))
    const categoryScore = Math.max(0, ...categoryWords.map((word) => wordMatchScore(queryWord, word))) * 0.85
    total += Math.max(nameScore, categoryScore)
  }

  return total / queryWords.length
}

export function searchProducts(products, search, category = 'All') {
  const query = normalizeText(search)
  const matchingCategory = products.filter((product) => category === 'All' || product.category === category)
  if (!query) return matchingCategory

  return matchingCategory
    .map((product, index) => ({ product, index, score: productMatchScore(product, query) }))
    .filter(({ score }) => score >= 50)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(({ product }) => product)
}
