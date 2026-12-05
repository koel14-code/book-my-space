import { Children, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { Variants } from 'motion/react';

interface AnimatedGroupProps {
  children: ReactNode;
  className?: string;
}

const containerVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.04,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: 'easeOut' },
  },
};

export function AnimatedGroup({ children, className }: AnimatedGroupProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      className={className}
      initial={prefersReducedMotion ? false : 'hidden'}
      whileInView={prefersReducedMotion ? undefined : 'visible'}
      viewport={{ once: true, amount: 0.12 }}
      variants={prefersReducedMotion ? undefined : containerVariants}
    >
      {Children.map(children, (child, index) => (
        <motion.div
          key={index}
          variants={prefersReducedMotion ? undefined : itemVariants}
        >
          {child}
        </motion.div>
      ))}
    </motion.div>
  );
}
