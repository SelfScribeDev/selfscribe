//! `Few<T>`: a list that is usually empty, stored in one pointer.
//!
//! Most nodes have no classes and no attributes; keeping those lists as `Few` instead of
//! `Vec` makes every `Node` 16 bytes smaller and avoids allocating for empty lists.

use std::ops::{Deref, DerefMut};

/// A boxed slice or nothing: 16 bytes, no allocation when empty, one when built from a
/// `Vec` of exact capacity. Pushing rebuilds the slice; lists here are tiny and rarely grow.
#[derive(Clone, PartialEq, Eq, Hash)]
pub struct Few<T>(Option<Box<[T]>>);

impl<T> Few<T> {
    /// The empty list.
    pub const fn new() -> Self {
        Few(None)
    }

    fn take_vec(&mut self) -> Vec<T> {
        self.0.take().map_or_else(Vec::new, Vec::from)
    }

    /// Appends `value`.
    pub fn push(&mut self, value: T) {
        let mut v = self.take_vec();
        v.push(value);
        *self = Few::from(v);
    }

    /// Appends every item of `iter`.
    pub fn extend<I: IntoIterator<Item = T>>(&mut self, iter: I) {
        let mut iter = iter.into_iter().peekable();
        if iter.peek().is_some() {
            let mut v = self.take_vec();
            v.extend(iter);
            *self = Few::from(v);
        }
    }

    /// Removes every item.
    pub fn clear(&mut self) {
        self.0 = None;
    }

    /// Keeps the items for which `f` is true.
    pub fn retain<F: FnMut(&T) -> bool>(&mut self, f: F) {
        if self.0.is_some() {
            let mut v = self.take_vec();
            v.retain(f);
            *self = Few::from(v);
        }
    }

    /// Inserts `value` at `index` (clamped to the length).
    pub fn insert(&mut self, index: usize, value: T) {
        let mut v = self.take_vec();
        let index = index.min(v.len());
        v.insert(index, value);
        *self = Few::from(v);
    }

    /// The items as a slice.
    pub fn as_slice(&self) -> &[T] {
        self.0.as_deref().unwrap_or(&[])
    }

    /// Converts into a `Vec`.
    pub fn into_vec(self) -> Vec<T> {
        self.0.map_or_else(Vec::new, Vec::from)
    }
}

impl<T> Default for Few<T> {
    fn default() -> Self {
        Few::new()
    }
}

impl<T> Deref for Few<T> {
    type Target = [T];
    fn deref(&self) -> &[T] {
        self.as_slice()
    }
}

impl<T> DerefMut for Few<T> {
    fn deref_mut(&mut self) -> &mut [T] {
        self.0.as_deref_mut().unwrap_or(&mut [])
    }
}

impl<T> From<Vec<T>> for Few<T> {
    fn from(v: Vec<T>) -> Self {
        if v.is_empty() {
            Few(None)
        } else {
            Few(Some(v.into_boxed_slice()))
        }
    }
}

impl<T> FromIterator<T> for Few<T> {
    fn from_iter<I: IntoIterator<Item = T>>(iter: I) -> Self {
        Few::from(iter.into_iter().collect::<Vec<T>>())
    }
}

impl<'a, T> IntoIterator for &'a Few<T> {
    type Item = &'a T;
    type IntoIter = std::slice::Iter<'a, T>;
    fn into_iter(self) -> Self::IntoIter {
        self.as_slice().iter()
    }
}

impl<T> IntoIterator for Few<T> {
    type Item = T;
    type IntoIter = std::vec::IntoIter<T>;
    fn into_iter(self) -> Self::IntoIter {
        self.into_vec().into_iter()
    }
}

impl<T: PartialEq> PartialEq<Vec<T>> for Few<T> {
    fn eq(&self, other: &Vec<T>) -> bool {
        self.as_slice() == other.as_slice()
    }
}

impl<T: PartialEq, const N: usize> PartialEq<[T; N]> for Few<T> {
    fn eq(&self, other: &[T; N]) -> bool {
        self.as_slice() == other.as_slice()
    }
}

impl<T: std::fmt::Debug> std::fmt::Debug for Few<T> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_list().entries(self.as_slice()).finish()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn behaves_like_a_small_vec() {
        let mut f: Few<u8> = Few::new();
        assert!(f.is_empty());
        assert_eq!(std::mem::size_of::<Few<String>>(), 16);
        f.push(1);
        f.extend([2, 3]);
        f.insert(0, 0);
        assert_eq!(f, vec![0, 1, 2, 3]);
        f.retain(|&x| x > 10);
        assert!(f.is_empty());
        let g: Few<u8> = (1..=2).collect();
        assert_eq!(g.iter().copied().sum::<u8>(), 3);
        assert_eq!(g.into_vec(), vec![1, 2]);
    }
}
