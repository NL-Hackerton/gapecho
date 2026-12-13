export interface Sample {
  id: string;
  title: string;
  subject: string;
  notes: string;
}

export const SAMPLES: Sample[] = [
  {
    id: 'photosynthesis',
    title: 'Photosynthesis',
    subject: 'Biology',
    notes: `# Photosynthesis
Photosynthesis is how plants, algae and some bacteria turn light energy into chemical energy stored in glucose.
It takes in carbon dioxide and water and releases oxygen as a by-product.

## Light-dependent reactions
- They happen in the thylakoid membranes of the chloroplast.
- Chlorophyll absorbs mostly red and blue light and reflects green light.
- Water molecules are split, which releases oxygen.
- The captured energy is stored in the carriers ATP and NADPH.

## Calvin cycle
- It takes place in the stroma and does not need light directly.
- The enzyme RuBisCO fixes carbon dioxide onto a five-carbon sugar.
- ATP and NADPH from the light reactions power the building of sugar.

## Limiting factors
- The rate of photosynthesis is limited by light intensity, carbon dioxide concentration and temperature.`,
  },
  {
    id: 'supply-demand',
    title: 'Supply and demand',
    subject: 'Economics',
    notes: `# Supply and demand
The law of demand says that when the price of a good rises, the quantity demanded falls.
The law of supply says that when the price rises, producers are willing to supply more.
The market equilibrium is the price where quantity supplied equals quantity demanded.

## Shifts
- A change in income, tastes or the price of related goods shifts the whole demand curve.
- A change in input costs or technology shifts the supply curve.
- A price above equilibrium creates a surplus, and a price below it creates a shortage.

## Elasticity
- Price elasticity of demand measures how strongly quantity demanded reacts to a price change.
- Goods with close substitutes usually have elastic demand.`,
  },
  {
    id: 'tcp',
    title: 'How TCP connections work',
    subject: 'Computer science',
    notes: `# TCP
TCP is a transport-layer protocol that gives applications a reliable, ordered byte stream over an unreliable network.

## Opening a connection
- A client and server open a connection with a three-way handshake: SYN, SYN-ACK, ACK.
- Each side picks an initial sequence number during the handshake.

## Reliability
- Every byte has a sequence number, and the receiver sends acknowledgements for data it got.
- If an acknowledgement does not arrive before a timeout, the sender retransmits the segment.
- Flow control uses the receiver's advertised window so a fast sender does not overwhelm a slow receiver.
- Congestion control, such as slow start, reduces the sending rate when the network is congested.`,
  },
];
