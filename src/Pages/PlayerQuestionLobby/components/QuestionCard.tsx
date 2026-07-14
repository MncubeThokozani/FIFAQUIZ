import React from 'react';
import './QuestionCard.css';

interface QuestionCardProps {
  question: string;
  className?: string;
}

const QuestionCard: React.FC<QuestionCardProps> = ({ question, className = '' }) => {
  return (
    <div className={`question-card ${className}`}>
      <div className="question-text">{question}</div>
    </div>
  );
};

export default QuestionCard;

