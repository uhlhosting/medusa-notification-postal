import { Text, Tooltip, clx } from "@medusajs/ui"
import { useRef, useState } from "react"

type TruncatedTextProps = {
  children: string
  weight?: "regular" | "plus"
  className?: string
}

/**
 * One line of a table cell that is cut where its column ends, with the whole
 * text as its tooltip while it is cut. Whether it is cut is measured when the
 * pointer reaches it, as the cells of `@medusajs/ui` do for a plain value.
 */
export const TruncatedText = ({ children, weight, className }: TruncatedTextProps) => {
  const ref = useRef<HTMLParagraphElement>(null)
  const [cut, setCut] = useState(false)
  const measure = () => {
    const element = ref.current

    if (element) {
      setCut(element.scrollWidth > element.clientWidth)
    }
  }

  return (
    <Tooltip content={children} hidden={!cut} className="max-w-[360px] break-words">
      <Text
        ref={ref}
        size="small"
        leading="compact"
        weight={weight}
        className={clx("truncate", className)}
        onMouseEnter={measure}
      >
        {children}
      </Text>
    </Tooltip>
  )
}
